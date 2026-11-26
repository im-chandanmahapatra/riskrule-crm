import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { makeServer } from "../server.mjs";
test("verified WhatsApp messages create one shared enquiry and replay safely", async (t) => {
  const env = {
    WHATSAPP_APP_SECRET: "test-application-secret",
    WHATSAPP_VERIFY_TOKEN: "test-verifier",
    WHATSAPP_PHONE_NUMBER_ID: "123",
  };
  const app = await makeServer({ location: ":memory:", env });
  await new Promise((resolve) => app.server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => app.server.close(resolve));
    await app.close();
  });
  const url = "http://127.0.0.1:" + app.server.address().port;
  const hook = url + "/webhooks/whatsapp";
  const verify = await fetch(
    hook +
      "?hub.mode=subscribe&hub.verify_token=test-verifier&hub.challenge=791",
  );
  assert.equal(await verify.text(), "791");
  const owner = await fetch(url + "/api/setup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Owner",
      email: "owner@example.test",
      password: "test-owner-password",
    }),
  });
  const cookie = owner.headers.get("set-cookie").split(";")[0];
  const payload = {
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: "123" },
              contacts: [
                { wa_id: "919876543210", profile: { name: "Sample buyer" } },
              ],
              messages: [
                {
                  id: "message-1",
                  from: "919876543210",
                  type: "text",
                  text: { body: "Is the plot available?" },
                  timestamp: "1770000000",
                },
              ],
            },
          },
        ],
      },
    ],
  };
  const deliver = (signed) => {
    const body = JSON.stringify(payload);
    return fetch(hook, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-hub-signature-256": signed
          ? "sha256=" +
            createHmac("sha256", env.WHATSAPP_APP_SECRET)
              .update(body)
              .digest("hex")
          : "invalid",
      },
      body,
    });
  };
  assert.equal((await deliver(false)).status, 403);
  assert.equal((await deliver(true)).status, 200);
  assert.equal((await deliver(true)).status, 200);
  const msg = payload.entry[0].changes[0].value.messages[0];
  msg.id = "message-2";
  msg.text.body = "Can we arrange a visit?";
  assert.equal((await deliver(true)).status, 200);
  const state = await (
    await fetch(url + "/api/state", { headers: { cookie } })
  ).json();
  assert.equal(state.leads.length, 1);
  assert.equal(state.leads[0].source, "WhatsApp");
  assert.equal(state.leads[0].assigneeId, null);
  assert.deepEqual(state.activities.map((a) => a.note).sort(), [
    "Can we arrange a visit?",
    "Is the plot available?",
  ]);
});
