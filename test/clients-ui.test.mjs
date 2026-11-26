import test from "node:test";
import assert from "node:assert/strict";
import {
  filterLeads,
  permissions,
  parseCSV,
  safe,
  dayKey,
} from "../public/lib/ui-model.mjs";

test("search matches plot codes and combines with stage and assignee filters", () => {
  const leads = [
    { id: 1, name: "Alex", plotId: 4, stage: "Contacted", assigneeId: 2 },
    { id: 3, name: "Lee", plotId: 4, stage: "New", assigneeId: null },
  ];
  const plots = [{ id: 4, code: "B-06", name: "East Field" }];
  assert.deepEqual(filterLeads(leads, plots, "b-06", "Contacted", "2"), [
    leads[0],
  ]);
  assert.deepEqual(filterLeads(leads, plots, "", "", "unassigned"), [leads[1]]);
});
test("grants can be independently delegated", () => {
  const hr = permissions({ role: "HR", grants: ["staff"] });
  assert.equal(hr.staff, true);
  assert.equal(hr.assign, false);
  assert.equal(hr.approve, false);
  assert.equal(
    permissions({ role: "Employee", grants: ["publish"] }).publish,
    true,
  );
});
test("CSV preview retains quoted commas, quoted newlines, escaped quotes, and empty fields", () => {
  const csv =
    '\uFEFFname,phone,source\r\n"Shah, Mira",,"Walk-in"\r\n"Text ""quoted""\nrow",555,Website\r\n';
  assert.deepEqual(parseCSV(csv), [
    { name: "Shah, Mira", phone: "", source: "Walk-in" },
    { name: 'Text "quoted"\nrow', phone: "555", source: "Website" },
  ]);
  assert.throws(() => parseCSV("name,name\nA,B"));
  assert.throws(() => parseCSV("name,code\nA"));
  assert.throws(() => parseCSV('name\n"unfinished'));
});
test("safe DOM interpolation covers HTML attributes and text", () => {
  assert.equal(safe('<a "x">&'), "&lt;a &quot;x&quot;&gt;&amp;");
  assert.equal(dayKey(new Date(2026, 10, 21, 23)), "2026-11-21");
});
test("CSV export quotes fields and neutralises spreadsheet formulas", async () => {
  const { toCSV, parseCSV } = await import("../public/lib/ui-model.mjs");
  const csv = toCSV([
    { name: 'A "quoted", name', phone: "+91 98765 43210", note: "=HYPERLINK(1)" },
  ]);
  const [back] = parseCSV(csv);
  assert.equal(back.name, 'A "quoted", name');
  assert.equal(back.phone, "+91 98765 43210");
  assert.equal(back.note, "'=HYPERLINK(1)");
});
test("pagination clamps the page index to the available pages", async () => {
  const { paginate } = await import("../public/lib/ui-model.mjs");
  const list = Array.from({ length: 45 }, (_, i) => i);
  assert.deepEqual(paginate(list, 2, 20).items, [40, 41, 42, 43, 44]);
  assert.equal(paginate(list, 9, 20).index, 2);
  assert.equal(paginate([], 3, 20).index, 0);
});
