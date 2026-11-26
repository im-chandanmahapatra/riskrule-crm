import test from "node:test";
import assert from "node:assert/strict";
import { createPortal } from "../portal.mjs";

const env = {
  PORTAL_ENABLED: "true",
  PORTAL_URL: "https://example.supabase.co",
  PORTAL_API_KEY: "public-test",
  PORTAL_ACCESS_TOKEN: "scoped-connector",
  PORTAL_ENQUIRIES_TABLE: "enquiries",
  PORTAL_ENQUIRY_COLUMNS:
    '{"sourceId":"id","name":"full_name","phone":"mobile","email":"email","interest":"plot_ref","message":"note"}',
  PORTAL_LISTINGS_TABLE: "plots",
  PORTAL_LISTING_COLUMNS:
    '{"plotId":"external_id","version":"published_version","price":"published_price","status":"availability"}',
};
const json = (data) => Response.json(data);

test("connection is opt-in and rejects insecure or incomplete configuration", () => {
  assert.equal(createPortal({}), null);
  assert.throws(
    () => createPortal({ ...env, PORTAL_URL: "http://example.com" }),
    /HTTPS/,
  );
  assert.throws(
    () => createPortal({ ...env, PORTAL_ENQUIRY_COLUMNS: "{}" }),
    /sourceId/,
  );
});

test("reconciliation pages by stable key, selects mapped columns and replays safely", async () => {
  const seen = new Set();
  const portal = createPortal(env, {
    fetch: async (url, options) => {
      assert.equal(options.headers.apikey, "public-test");
      assert.equal(options.headers.Authorization, "Bearer scoped-connector");
      assert.equal(url.pathname, "/rest/v1/enquiries");
      assert.equal(
        url.searchParams.get("select"),
        "id,full_name,mobile,email,plot_ref,note",
      );
      if (url.searchParams.has("id")) return json([]);
      return json([
        { id: 1, full_name: "Buyer", mobile: "1234", plot_ref: "P-1" },
      ]);
    },
  });
  const receive = async (row) => {
    assert.deepEqual(row, {
      sourceId: "1",
      name: "Buyer",
      phone: "1234",
      email: "",
      interest: "P-1",
      message: "",
    });
    if (seen.has(row.sourceId)) return false;
    seen.add(row.sourceId);
    return true;
  };
  assert.deepEqual(await portal.importEnquiries(receive), {
    scanned: 1,
    inserted: 1,
    existing: 0,
  });
  assert.deepEqual(await portal.importEnquiries(receive), {
    scanned: 1,
    inserted: 0,
    existing: 1,
  });
});

test("publish uses a version guard and only public fields", async () => {
  const portal = createPortal(env, {
    fetch: async (url, options) => {
      assert.equal(options.method, "PATCH");
      assert.equal(url.searchParams.get("published_version"), "lt.2");
      assert.equal(url.searchParams.get("external_id"), "eq.P-1");
      assert.deepEqual(JSON.parse(options.body), {
        published_version: 2,
        published_price: 500,
        availability: "Reserved",
      });
      return json([{ published_version: 2 }]);
    },
  });
  assert.equal(
    await portal.publishListing({
      plotId: "P-1",
      version: 2,
      price: 500,
      status: "Reserved",
      customer: "private",
    }),
    "published",
  );
});

test("retries transient delivery failure and recognizes a previous commit", async () => {
  let calls = 0;
  const portal = createPortal(env, {
    sleep: async () => {},
    fetch: async (url, options) => {
      calls++;
      if (calls === 1) return new Response(null, { status: 503 });
      if (options.method === "PATCH") return json([]);
      return json([
        { published_version: 2, published_price: 500, availability: "Sold" },
      ]);
    },
  });
  assert.equal(
    await portal.publishListing({
      plotId: "P-1",
      version: 2,
      price: 500,
      status: "Sold",
    }),
    "current",
  );
  assert.equal(calls, 3);
});

test("reports missing mappings, same-version conflicts and stale deliveries", async () => {
  let remote = [];
  const portal = createPortal(env, {
    fetch: async (url, options) =>
      json(options.method === "PATCH" ? [] : remote),
  });
  const listing = {
    plotId: "P-1",
    version: 2,
    price: 500,
    status: "Available",
  };
  await assert.rejects(portal.publishListing(listing), /mapping/);
  remote = [
    { published_version: 2, published_price: 42, availability: "Available" },
  ];
  await assert.rejects(portal.publishListing(listing), /conflict/i);
  remote = [
    { published_version: 3, published_price: 42, availability: "Available" },
  ];
  assert.equal(await portal.publishListing(listing), "superseded");
});
