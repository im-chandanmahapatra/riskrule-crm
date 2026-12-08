import { setTimeout as delay } from "node:timers/promises";

const identifier = /^[A-Za-z_][A-Za-z0-9_]*$/;
const recordKey = /^[A-Za-z0-9_-]{1,200}$/;
const enquiryFields = [
  "sourceId",
  "name",
  "phone",
  "email",
  "interest",
  "message",
];
const listingFields = ["plotId", "version", "price", "status"];

function columnMap(raw, fields, required) {
  const mapping = JSON.parse(raw || "{}");
  for (const key of required) {
    if (!mapping?.[key])
      throw new Error("Missing portal column mapping for " + key);
  }
  for (const [key, value] of Object.entries(mapping)) {
    if (
      !fields.includes(key) ||
      typeof value !== "string" ||
      !identifier.test(value)
    ) {
      throw new Error("Invalid portal column mapping for " + key);
    }
  }
  if (new Set(Object.values(mapping)).size !== Object.keys(mapping).length) {
    throw new Error("Portal columns must be distinct");
  }
  return mapping;
}

function tableName(value) {
  if (!value || !identifier.test(value))
    throw new Error("A valid portal table name is required");
  return value;
}

function sourceKey(value) {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    throw new Error(
      "Portal numeric IDs must be safe integers or supplied as text",
    );
  }
  if (value == null || !recordKey.test(String(value)))
    throw new Error("Invalid portal record ID");
  return String(value);
}

export function createPortal(env = process.env, dependencies = {}) {
  if (env.PORTAL_ENABLED !== "true") return null;
  const base = new URL(env.PORTAL_URL);
  if (
    base.protocol !== "https:" ||
    base.username ||
    base.password ||
    base.pathname !== "/" ||
    base.search ||
    base.hash
  ) {
    throw new Error("PORTAL_URL must be an HTTPS project origin");
  }
  if (!env.PORTAL_API_KEY || !env.PORTAL_ACCESS_TOKEN) {
    throw new Error(
      "Configure the portal API key and scoped connector access token",
    );
  }
  const enquiries = tableName(env.PORTAL_ENQUIRIES_TABLE);
  const listings = tableName(env.PORTAL_LISTINGS_TABLE);
  const ec = columnMap(env.PORTAL_ENQUIRY_COLUMNS, enquiryFields, [
    "sourceId",
    "name",
  ]);
  if (!ec.phone && !ec.email)
    throw new Error("Map a phone or email column for portal enquiries");
  const lc = columnMap(
    env.PORTAL_LISTING_COLUMNS,
    listingFields,
    listingFields,
  );
  const fetchImpl = dependencies.fetch ?? fetch;
  const sleep = dependencies.sleep ?? delay;
  const headers = {
    apikey: env.PORTAL_API_KEY,
    Authorization: "Bearer " + env.PORTAL_ACCESS_TOKEN,
    Accept: "application/json",
  };

  async function request(table, params, patch) {
    const url = new URL("/rest/v1/" + table, base);
    url.search = new URLSearchParams(params).toString();
    const options = patch
      ? {
          method: "PATCH",
          body: JSON.stringify(patch),
          headers: {
            ...headers,
            "Content-Type": "application/json",
            Prefer: "return=representation",
          },
        }
      : { method: "GET", headers };
    for (let attempt = 0; attempt < 3; attempt++) {
      let response;
      try {
        response = await fetchImpl(url, {
          ...options,
          signal: AbortSignal.timeout(10000),
          redirect: "error",
        });
      } catch {
        if (attempt === 2) throw new Error("Portal connection failed");
      }
      if (response?.ok) {
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error("Invalid portal response");
        return rows;
      }
      if (response) {
        await response.body?.cancel();
        if (
          attempt === 2 ||
          (response.status !== 429 && response.status < 500)
        ) {
          throw new Error("Portal request failed with HTTP " + response.status);
        }
      }
      await sleep(250 * 2 ** attempt);
    }
  }

  async function importEnquiries(receive) {
    const counts = { scanned: 0, inserted: 0, existing: 0 };
    const params = {
      select: Object.values(ec).join(","),
      order: ec.sourceId + ".asc",
      limit: "100",
    };
    let lastKey;
    let failures = 0;
    while (true) {
      const rows = await request(enquiries, params);
      if (rows.length === 0) break;
      const nextKey = sourceKey(rows.at(-1)[ec.sourceId]);
      if (nextKey === lastKey)
        throw new Error("Portal enquiry paging did not advance");
      for (const row of rows) {
        counts.scanned++;
        try {
          const record = {};
          for (const key of enquiryFields)
            record[key] = String(row[ec[key]] ?? "").trim();
          record.sourceId = sourceKey(row[ec.sourceId]);
          if (!record.name || !(record.phone || record.email))
            throw new Error("Incomplete enquiry");
          if (await receive(record)) counts.inserted++;
          else counts.existing++;
        } catch {
          failures++;
        }
      }
      params[ec.sourceId] = "gt." + nextKey;
      lastKey = nextKey;
    }
    if (failures)
      throw new Error(failures + " portal enquiries require review or retry");
    return counts;
  }

  async function publishListing({ plotId, version, price, status }) {
    const id = sourceKey(plotId);
    if (
      !Number.isSafeInteger(version) ||
      version < 1 ||
      !Number.isFinite(price) ||
      price < 0 ||
      typeof status !== "string" ||
      !status.trim()
    ) {
      throw new Error(
        "Invalid approved listing version, price, or availability",
      );
    }
    const filter = { [lc.plotId]: "eq." + id };
    const changed = await request(
      listings,
      {
        ...filter,
        [lc.version]: "lt." + version,
        select: lc.version,
      },
      { [lc.version]: version, [lc.price]: price, [lc.status]: status },
    );
    if (changed.length === 1 && Number(changed[0][lc.version]) === version)
      return "published";
    if (changed.length) throw new Error("Ambiguous portal listing mapping");
    const rows = await request(listings, {
      ...filter,
      select: [lc.version, lc.price, lc.status].join(","),
    });
    if (rows.length !== 1)
      throw new Error("Verify the riskrule.in plan mapping and connector permissions");
    const row = rows[0];
    const remoteVersion = Number(row[lc.version]);
    if (remoteVersion > version) return "superseded";
    if (
      remoteVersion === version &&
      row[lc.price] != null &&
      Number(row[lc.price]) === price &&
      row[lc.status] === status
    )
      return "current";
    throw new Error("Portal listing version conflict");
  }

  return { importEnquiries, publishListing };
}
