/* Load benchmark: seeds a large synthetic workspace in memory, then times the snapshot
   endpoint the browser polls. Usage: node scripts/benchmark.mjs [leads] [activitiesPerLead] */
import { gzipSync } from "node:zlib";
import { randomUUID } from "node:crypto";
import { openStore } from "../store.mjs";
import { bootstrap, state } from "../crm.mjs";

const leads = Number(process.argv[2] || 5000);
const perLead = Number(process.argv[3] || 4);
const db = await openStore(":memory:");
const ownerId = await db.tx((q) =>
  bootstrap(q, { name: "Owner", email: "o@example.test", password: "benchmark-password-1" }),
);
const stages = ["New enquiry", "Contacted", "Qualified", "Demo scheduled", "Proposal", "Lost"];
const sources = ["riskrule.in", "WhatsApp", "Direct", "Referral (/r/)", "Prop Desk"];
const seedStart = performance.now();
await db.tx(async (q) => {
  for (let i = 0; i < 20; i++)
    await q(
      "INSERT INTO plots(id,code,name,price) VALUES(?,?,?,?)",
      "plan" + i,
      "RR-" + i,
      "RiskRule Plan " + i,
      999 + i * 500,
    );
  const day = new Date().toISOString();
  for (let i = 0; i < leads; i++) {
    const id = randomUUID();
    await q(
      "INSERT INTO leads(id,name,email,phone,source,private,stage,next_action,due,interest,message,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
      id,
      "Trader " + i,
      "trader" + i + "@riskrule.test",
      "+9190000" + String(i).padStart(5, "0"),
      sources[i % sources.length],
      0,
      stages[i % stages.length],
      "Follow up trader",
      day.slice(0, 10),
      "",
      "",
      day,
    );
    for (let a = 0; a < perLead; a++)
      await q(
        "INSERT INTO activities VALUES(?,?,?,?,?,?)",
        randomUUID(),
        id,
        ownerId,
        "Call",
        "Discussed broker sync and RiskRule annual subscription.",
        day,
      );
  }
});
console.log(`seeded ${leads} leads, ${leads * perLead} activities in ${Math.round(performance.now() - seedStart)} ms`);

const runs = 5;
const times = [];
let bytes = 0;
for (let i = 0; i < runs; i++) {
  const t0 = performance.now();
  const snapshot = await db.tx((q) => state(q, ownerId), { readOnly: true });
  const body = Buffer.from(JSON.stringify(snapshot));
  times.push(performance.now() - t0);
  bytes = body.length;
  if (i === 0) var zipped = gzipSync(body).length;
}
times.sort((a, b) => a - b);
console.log(
  `state(): median ${Math.round(times[Math.floor(runs / 2)])} ms, payload ${(bytes / 1024 / 1024).toFixed(2)} MB (${(zipped / 1024 / 1024).toFixed(2)} MB gzipped)`,
);
const q = async (sql, ...args) => db.tx((x) => x(sql, ...args), { readOnly: true });
const t1 = performance.now();
await q("SELECT * FROM leads WHERE stage=? ORDER BY created_at DESC LIMIT 20", "Proposal");
console.log(`indexed page query: ${(performance.now() - t1).toFixed(1)} ms`);
await db.close();
