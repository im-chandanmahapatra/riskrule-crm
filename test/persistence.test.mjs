import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openStore } from "../store.mjs";
import { act, bootstrap, state } from "../crm.mjs";

test("the owner and saved lead survive a database restart", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "crm-persistence-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, "records.sqlite");
  let db = await openStore(file);
  const owner = await db.tx((q) =>
    bootstrap(q, {
      name: "Owner",
      email: "owner@example.test",
      password: "fixture-password!",
    }),
  );
  const { id } = await db.tx((q) =>
    act(q, owner, {
      action: "createLead",
      name: "Returning buyer",
      phone: "12345678",
      private: true,
    }),
  );
  await db.close();
  db = await openStore(file);
  try {
    const view = await db.tx((q) => state(q, owner));
    assert.equal(view.me.role, "Owner");
    assert.equal(view.leads[0].id, id);
    assert.equal(view.leads[0].private, true);
  } finally {
    await db.close();
  }
});
