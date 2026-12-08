import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../store.mjs";
import { createSync } from "../sync.mjs";

const enquiry = {
  sourceId: "E-12",
  name: "Buyer",
  phone: "12345678",
  email: "buyer@example.test",
  interest: "portal-plot-8",
  message: "Please arrange a site visit.",
};

async function fixture(t) {
  const db = await openStore(":memory:");
  t.after(() => db.close());
  const sql = (query, ...args) => db.tx((q) => q(query, ...args));
  await sql(
    "INSERT INTO plots(id,code,name,price,external_id,published_price,published_status,published_version) VALUES('crm-8','A8','East plot',250,'portal-plot-8',200,'Available',1)",
  );
  return { db, sql };
}

test("saves the original enquiry in the shared inbox once and publishes only approved values", async (t) => {
  const { db, sql } = await fixture(t);
  const sent = [];
  const portal = {
    async importEnquiries(receive) {
      return { inserted: Number(await receive(enquiry)) };
    },
    async publishListing(record) {
      sent.push(record);
      return "published";
    },
  };
  const sync = createSync(db, portal);
  assert.deepEqual(await sync(), { imported: 1, published: 1 });
  assert.deepEqual(await sync(), { imported: 0, published: 0 });
  assert.deepEqual(sent, [
    { plotId: "portal-plot-8", price: 200, status: "Available", version: 1 },
  ]);
  const [lead] = await sql("SELECT * FROM leads");
  assert.equal(lead.private, 0);
  assert.equal(lead.assigneeId, null);
  assert.equal(lead.source, "riskrule.in");
  assert.equal(lead.nextAction, "Onboard trader");
  assert.ok(lead.due);
  assert.equal(lead.plotId, "crm-8");
  assert.equal(lead.interest, enquiry.interest);
  assert.equal(lead.message, enquiry.message);
});

test("a failed receipt can retry; enquiry scans and other listings still make progress", async (t) => {
  const { db, sql } = await fixture(t);
  let fail = true;
  const sync = createSync(db, {
    async importEnquiries(receive) {
      return { inserted: Number(await receive(enquiry)) };
    },
    async publishListing() {
      if (fail) throw Error("Portal unavailable");
      return "current";
    },
  });
  await assert.rejects(sync(), /publish/i);
  assert.equal(
    (await sql("SELECT delivered_version FROM plots"))[0].deliveredVersion,
    null,
  );
  assert.equal((await sql("SELECT id FROM leads")).length, 1);
  fail = false;
  assert.deepEqual(await sync(), { imported: 0, published: 1 });
});

test("an acknowledgement for an old approved version cannot mark a new version delivered", async (t) => {
  const { db, sql } = await fixture(t);
  const sync = createSync(db, {
    async importEnquiries() {
      return { inserted: 0 };
    },
    async publishListing() {
      await sql("UPDATE plots SET published_version=2");
      return "published";
    },
  });
  assert.deepEqual(await sync(), { imported: 0, published: 0 });
  assert.equal(
    (await sql("SELECT delivered_version FROM plots"))[0].deliveredVersion,
    null,
  );
});

test("unmapped listings stay pending and report a setup error", async (t) => {
  const { db, sql } = await fixture(t);
  await sql("UPDATE plots SET external_id=NULL");
  const sync = createSync(db, {
    async importEnquiries() {
      return { inserted: 0 };
    },
    async publishListing() {
      throw Error("Unexpected delivery");
    },
  });
  await assert.rejects(sync(), /mapping/);
  assert.equal(
    (await sql("SELECT delivered_version FROM plots"))[0].deliveredVersion,
    null,
  );
});
