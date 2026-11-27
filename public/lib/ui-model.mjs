export function safe(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
export function dayKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function permissions(user) {
  const owner = user.role === "Owner",
    manager = user.role === "Manager",
    hr = user.role === "HR";
  const has = (name) => (user.grants ?? []).includes(name);
  return {
    owner,
    manager,
    hr,
    assign: owner || manager || (hr && has("assign")),
    staff: owner || (hr && has("staff")),
    approve: owner || (manager && has("approve")),
    publish: owner || has("publish"),
  };
}
export function filterLeads(leads, plots, query, stage, assignee) {
  const needle = query.trim().toLowerCase();
  const byId = new Map(plots.map((p) => [p.id, p]));
  return leads.filter((l) => {
    const plot = byId.get(l.plotId);
    return (
      (!stage || l.stage === stage) &&
      (!assignee ||
        (assignee === "unassigned"
          ? !l.assigneeId
          : String(l.assigneeId) === assignee)) &&
      (!needle ||
        [l.name, l.email, l.phone, l.source, plot?.code, plot?.name].some((v) =>
          String(v ?? "")
            .toLowerCase()
            .includes(needle),
        ))
    );
  });
}
export function parseCSV(input) {
  const text = input.replace(/^\uFEFF/, "");
  let row = [],
    field = "",
    quoted = false,
    ended = false;
  const rows = [];
  function finish() {
    row.push(field);
    if (row.some((v) => v.trim())) rows.push(row);
    row = [];
    field = "";
    ended = false;
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        ended = true;
      } else field += c;
    } else if (c === ",") {
      row.push(field);
      field = "";
      ended = false;
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      finish();
    } else if (c === '"' && !field && !ended) {
      quoted = true;
    } else if (ended || c === '"') {
      throw new Error("Check the quotation marks in your CSV.");
    } else field += c;
  }
  if (quoted)
    throw new Error("A quoted field is missing its closing quotation mark.");
  finish();
  const headers = (rows.shift() || []).map((v) => v.trim());
  if (
    !headers.length ||
    headers.some((v) => !v) ||
    new Set(headers).size !== headers.length
  )
    throw new Error("Each CSV column needs its own header.");
  if (!rows.length) throw new Error("Add at least one data row.");
  return rows.map((values, i) => {
    if (values.length !== headers.length)
      throw new Error("Check the column count on row " + (i + 2) + ".");
    return Object.fromEntries(
      headers.map((header, j) => [header, values[j].trim()]),
    );
  });
}
export function leadBreakdown(leads, field) {
  const totals = new Map();
  for (const lead of leads) {
    const label = lead[field] || "Unspecified";
    totals.set(label, (totals.get(label) || 0) + 1);
  }
  const groups = [...totals].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]));
  if (groups.length <= 6) return groups;
  return [...groups.slice(0,5), ["Remaining groups",groups.slice(5).reduce((sum,g)=>sum+g[1],0)]];
}
/* Spreadsheet-safe CSV: quotes every field and neutralises formula prefixes. */
export function toCSV(rows) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const cell = (value) => {
    let text = String(value ?? "");
    if (/^[=@\t\r]/.test(text) || /^[+-][^\d\s]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  };
  return [headers, ...rows.map((r) => headers.map((k) => r[k]))]
    .map((line) => line.map(cell).join(","))
    .join("\r\n");
}
export function paginate(items, index, size) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(Math.max(0, Number(index) || 0), pages - 1);
  return {
    index: page,
    pages,
    items: items.slice(page * size, page * size + size),
  };
}
/* Same rule as the server's phoneKey(): digits only, last ten kept, ignored below seven digits. */
export function phoneKey(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length < 7 ? "" : digits.slice(-10);
}
/* Other visible leads that share this lead's phone number or email, newest first. */
export function possibleDuplicates(lead, leads) {
  const key = phoneKey(lead.phone);
  const mail = (lead.email || "").toLowerCase();
  if (!key && !mail) return [];
  return leads.filter(
    (other) =>
      other.id !== lead.id &&
      ((key && phoneKey(other.phone) === key) ||
        (mail && (other.email || "").toLowerCase() === mail)),
  );
}
