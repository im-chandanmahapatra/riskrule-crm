import test from "node:test";
import assert from "node:assert/strict";
import { makeServer } from "../server.mjs";
test("demo sign-in uses a different cookie from the owner workspace", async (t) => {
  const demo = await makeServer({ location: ":memory:", demo: true });
  await new Promise((done) => demo.server.listen(0, "127.0.0.1", done));
  t.after(async () => {
    await new Promise((done) => demo.server.close(done));
    await demo.close();
  });
  const url = "http://127.0.0.1:" + demo.server.address().port;
  const response = await fetch(url + "/demo", { redirect: "manual" });
  const cookie = response.headers.get("set-cookie").split(";")[0];
  assert.match(cookie, /^crm_demo_session=/);
  assert.equal(
    (await fetch(url + "/api/state", { headers: { cookie } })).status,
    200,
  );
});
test("HTTP setup, authentication, origin check, persist and logout", async (t) => {
  const app = await makeServer({ location: ":memory:" });
  await new Promise((done) => app.server.listen(0, "127.0.0.1", done));
  t.after(async () => {
    await new Promise((done) => app.server.close(done));
    await app.close();
  });
  const url = "http://127.0.0.1:" + app.server.address().port;
  const post = (path, data, cookie = "", origin = url) =>
    fetch(url + path, {
      method: "POST",
      headers: { "content-type": "application/json", cookie, origin },
      body: JSON.stringify(data),
    });
  assert.equal((await fetch(url + "/api/state")).status, 401);
  const setup = await post("/api/setup", {
    name: "Owner",
    email: "a@example.test",
    password: "a-test-password!",
    demo: false,
  });
  assert.equal(setup.status, 200);
  const cookie = setup.headers.get("set-cookie").split(";")[0];
  assert.equal(
    (
      await post(
        "/api/action",
        { action: "createLead", name: "Buyer", phone: "12345" },
        cookie,
        "https://foreign.example",
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await post(
        "/api/action",
        { action: "createLead", name: "Buyer", phone: "12345" },
        cookie,
      )
    ).status,
    200,
  );
  assert.equal(
    (await (await fetch(url + "/api/state", { headers: { cookie } })).json())
      .leads.length,
    1,
  );
  await post("/api/logout", {}, cookie);
  assert.equal(
    (await fetch(url + "/api/state", { headers: { cookie } })).status,
    401,
  );
  assert.equal(
    (
      await post("/api/login", {
        email: "a@example.test",
        password: "a-test-password!",
      })
    ).status,
    200,
  );
});
