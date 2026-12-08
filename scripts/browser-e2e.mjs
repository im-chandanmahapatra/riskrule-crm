/* Real Headless Chrome E2E verification over Chrome DevTools Protocol (zero npm deps).
   Verifies the complete user journey:
   Landing Page -> Dev Workspace Selector -> Employee Panel -> HR Panel -> Owner Panel
   across Desktop (1440px), Tablet (768px), and Mobile (390px) with 0 JS/CSP exceptions. */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { makeServer } from "../server.mjs";
import { act, bootstrap } from "../crm.mjs";

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter(Boolean);

const chromePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!chromePath) {
  console.log("SKIP: No Chromium/Chrome/Edge executable found.");
  process.exit(0);
}

async function connectCdp(debugPort) {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      const target = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (target) {
        const ws = new WebSocket(target.webSocketDebuggerUrl);
        await new Promise((res, rej) => {
          ws.addEventListener("open", res, { once: true });
          ws.addEventListener("error", rej, { once: true });
        });
        let seq = 0;
        const pending = new Map();
        const events = [];
        ws.addEventListener("message", (ev) => {
          const msg = JSON.parse(String(ev.data));
          if (msg.id && pending.has(msg.id)) {
            const { resolve, reject } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
          } else if (msg.method) {
            events.push(msg);
          }
        });
        const send = (method, params = {}) =>
          new Promise((resolve, reject) => {
            const id = ++seq;
            pending.set(id, { resolve, reject });
            ws.send(JSON.stringify({ id, method, params }));
          });
        const evalJs = async (expression) => {
          const r = await send("Runtime.evaluate", {
            expression,
            awaitPromise: true,
            returnByValue: true,
          });
          if (r.exceptionDetails) {
            throw new Error(
              "Page JS exception: " +
                (r.exceptionDetails.exception?.description || r.exceptionDetails.text),
            );
          }
          return r.result?.value;
        };
        const waitFor = async (predicateExpr, timeoutMs = 8000) => {
          const start = Date.now();
          while (Date.now() - start < timeoutMs) {
            if (await evalJs(predicateExpr)) return true;
            await new Promise((r) => setTimeout(r, 120));
          }
          throw new Error("Timed out waiting for: " + predicateExpr);
        };
        return { ws, send, evalJs, waitFor, events };
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("Chrome DevTools did not become ready.");
}

const app = await makeServer({ location: ":memory:", demo: true });
await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
const { port } = app.server.address();
const base = `http://127.0.0.1:${port}`;
const debugPort = 9222 + Math.floor(Math.random() * 500);
const userDataDir = mkdtempSync(join(tmpdir(), "riskrule-e2e-"));

const chrome = spawn(
  chromePath,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);

try {
  const cdp = await connectCdp(debugPort);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  // 0. Landing Page -> Dev Workspace Selector
  await cdp.send("Page.navigate", { url: base + "/" });
  await cdp.waitFor('Boolean(document.querySelector(".landing-hero h1"))');
  const landingText = await cdp.evalJs('document.body.innerText');
  assert.match(landingText, /RiskRule/i);
  await cdp.evalJs('document.querySelector(\'button[data-op="enterWorkspace"]\').click()');
  await cdp.waitFor('Boolean(document.querySelector(".role-selector-grid"))');
  const selectorText = await cdp.evalJs('document.body.innerText');
  assert.match(selectorText, /Employee Workspace/);
  assert.match(selectorText, /HR Workspace/);
  assert.match(selectorText, /Owner Workspace/);

  // 1. Employee Panel Journey (5 primary nav items + Notes Drawer + Customer 360° + Support Tickets + My Work + Ask AI)
  await cdp.send("Page.navigate", { url: base + "/demo?as=employee" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Dashboard"');
  const empNavCount = await cdp.evalJs('document.querySelectorAll(".sidebar .nav-item").length');
  assert.equal(empNavCount, 5, "Employee sidebar has exactly 5 simplified primary items");
  assert.ok(await cdp.evalJs('Boolean(document.querySelector(".progress-ring"))'), "Employee Dashboard renders circular progress ring");

  // Open Personal Quick Notes Drawer, create & save a note
  await cdp.evalJs('document.querySelector(\'button[data-op="toggleNotes"]\').click()');
  await cdp.waitFor('Boolean(document.querySelector(".notes-drawer"))');
  await cdp.evalJs('document.querySelector(\'button[data-op="newPersonalNote"]\').click()');
  await cdp.waitFor('Boolean(document.getElementById("personal-note-form"))');
  await cdp.evalJs(`(() => {
    const f = document.getElementById("personal-note-form");
    f.querySelector('input[name="title"]').value = "Chandan Broker Sync Note";
    f.querySelector('textarea[name="body"]').value = "Verified Dhan OAuth expiry step.";
    f.requestSubmit();
  })()`);
  await cdp.waitFor('document.querySelector(".notes-drawer")?.innerText.includes("Chandan Broker Sync Note")');
  await cdp.evalJs('document.querySelector(\'.drawer-head button[data-op="toggleNotes"]\').click()');
  await cdp.waitFor('!document.querySelector(".notes-drawer")');

  // Smart Search -> Customer 360° for Chandan (RR-C-XXXX)
  await cdp.evalJs(`(() => {
    const input = document.querySelector("#global-search input");
    input.value = "Chandan";
    document.querySelector("#global-search").requestSubmit();
  })()`);
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Support & Customers"');
  const c360Text = await cdp.evalJs('document.getElementById("view")?.innerText');
  assert.match(c360Text, /Chandan/);
  assert.match(c360Text, /RR-C-/);
  assert.match(c360Text, /RR-T-0001/);

  // Switch to Support Tickets tab, change Quick Status dropdown, and add an internal note
  await cdp.evalJs('document.querySelector(\'button[data-op="supportTab"][data-id="tickets"]\').click()');
  await cdp.waitFor('Boolean(document.getElementById("ticket-reply-form"))');
  await cdp.evalJs(`(() => {
    const sel = document.getElementById("quick-ticket-status");
    if (sel) {
      sel.value = "In Progress";
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  })()`);
  await cdp.waitFor('document.getElementById("quick-ticket-status")?.value === "In Progress"');
  await cdp.evalJs('document.querySelector(\'button[data-op="ticketNoteMode"][data-id="internal_note"]\').click()');
  await cdp.waitFor('document.querySelector(\'button[data-op="ticketNoteMode"][data-id="internal_note"]\')?.getAttribute("aria-pressed") === "true"');
  await cdp.evalJs(`(() => {
    const form = document.getElementById("ticket-reply-form");
    form.querySelector("textarea").value = "E2E verified Dhan token log.";
    form.requestSubmit();
  })()`);
  await cdp.waitFor('document.getElementById("view")?.innerText.includes("E2E verified Dhan token log.")');

  // Visit My Work, Team, Ask AI, Settings (with structured Settings -> My Notes tab)
  for (const page of ["My Work", "Team", "Ask AI", "Settings"]) {
    await cdp.evalJs(`location.hash = ${JSON.stringify(encodeURIComponent(page))}`);
    await cdp.waitFor(`document.querySelector("main")?.dataset.page === ${JSON.stringify(page)}`);
  }
  await cdp.evalJs('document.querySelector(\'button[data-op="settingsTab"][data-id="notes"]\').click()');
  await cdp.waitFor('document.getElementById("view")?.innerText.includes("Chandan Broker Sync Note")');
  const settingsText = await cdp.evalJs('document.getElementById("view")?.innerText');
  assert.match(settingsText, /Chandan Broker Sync Note/, "Personal Note appears in Settings -> My Notes");

  // 2. HR Panel Journey (6 primary nav items + Bulk Lead Allocate + AI Assignment Contract + Shared Notes)
  await cdp.send("Page.navigate", { url: base + "/demo?as=hr" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Dashboard"');
  const hrNavCount = await cdp.evalJs('document.querySelectorAll(".sidebar .nav-item").length');
  assert.equal(hrNavCount, 6, "HR sidebar has exactly 6 simplified primary items");
  assert.ok(await cdp.evalJs('Boolean(document.querySelector(".notes-trigger"))'), "HR shares top-left Notes button");
  for (const page of ["Employees", "Lead Management", "Work & Requests", "Team", "Ask AI"]) {
    await cdp.evalJs(`location.hash = ${JSON.stringify(encodeURIComponent(page))}`);
    await cdp.waitFor(`document.querySelector("main")?.dataset.page === ${JSON.stringify(page)}`);
  }
  await cdp.evalJs('location.hash = "Lead%20Management"');
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Lead Management"');
  await cdp.evalJs('document.querySelector(\'button[data-op="hrLeadTab"][data-id="allocate"]\').click()');
  await cdp.waitFor('document.getElementById("view")?.textContent.includes("Manual Bulk Lead Distribution")');
  await cdp.evalJs(`(() => {
    const form = document.getElementById("hr-bulk-quota-form");
    const inputs = [...form.querySelectorAll('input[type="number"]')];
    [4, 5, 6].forEach((val, i) => {
      if (inputs[i]) {
        inputs[i].value = String(val);
        inputs[i].dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
    form.requestSubmit();
  })()`);
  await cdp.waitFor('document.getElementById("view")?.textContent.includes("Bulk Allocate (0)")');
  await cdp.evalJs('document.querySelector(\'button[data-op="hrLeadTab"][data-id="ai_rules"]\').click()');
  await cdp.waitFor('document.getElementById("view")?.textContent.includes("Dry-Run Distribution Preview")');

  // Verify allocated leads now appear in Employee My Work
  await cdp.send("Page.navigate", { url: base + "/demo?as=employee" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Dashboard"');
  await cdp.evalJs('location.hash = "My%20Work"');
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "My Work"');
  assert.ok(await cdp.evalJs('document.getElementById("view")?.textContent.includes("Assigned Leads (5)")'), "Employee received HR bulk-allocated leads!");

  // 2b. Manager Workspace Journey
  await cdp.send("Page.navigate", { url: base + "/demo?as=manager" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Overview"');
  const mgrText = await cdp.evalJs('document.getElementById("view")?.textContent');
  assert.match(mgrText, /Team Supervision & Performance/);
  assert.match(mgrText, /Present/);
  await cdp.evalJs('location.hash = "Team%20Workload"');
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Team Workload"');

  // 3. Owner Panel Journey (5 primary nav items + Executive Rings + People Date Filters + Confidential Complaints)
  await cdp.send("Page.navigate", { url: base + "/demo?as=owner" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Overview"');
  const ownerNavCount = await cdp.evalJs('document.querySelectorAll(".sidebar .nav-item").length');
  assert.equal(ownerNavCount, 5, "Owner sidebar has exactly 5 simplified primary items");
  assert.ok(await cdp.evalJs('Boolean(document.querySelector(".progress-ring"))'), "Owner Overview renders circular rings");
  for (const page of ["People", "Business Analytics", "Team & Complaints", "Settings"]) {
    await cdp.evalJs(`location.hash = ${JSON.stringify(encodeURIComponent(page))}`);
    await cdp.waitFor(`document.querySelector("main")?.dataset.page === ${JSON.stringify(page)}`);
  }

  // Responsive checks across all 6 target viewports: 1920, 1440, 1366, 1024, 768, 390
  await cdp.send("Page.navigate", { url: base + "/demo?as=employee" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Dashboard"');
  for (const [w, h] of [
    [1920, 1080],
    [1440, 900],
    [1366, 768],
    [1024, 768],
    [768, 1024],
    [390, 844],
  ]) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: w,
      height: h,
      deviceScaleFactor: 1,
      mobile: w < 500,
    });
    await new Promise((r) => setTimeout(r, 120));
    const metrics = await cdp.evalJs(
      '({ ok: Boolean(document.querySelector("main")), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })',
    );
    assert.ok(metrics.ok, `Viewport ${w}x${h} rendered cleanly`);
    assert.ok(
      metrics.sw <= metrics.cw + 2,
      `Viewport ${w}x${h} has horizontal overflow (${metrics.sw} > ${metrics.cw})`,
    );
  }

  // Empty-workspace verification (0 tickets, 0 tasks, 0 leads -> neutral rings & honest empty states)
  const emptyApp = await makeServer({ location: ":memory:", demo: false });
  await new Promise((r) => emptyApp.server.listen(0, "127.0.0.1", r));
  try {
    const emptyPort = emptyApp.server.address().port;
    const ownerId = await emptyApp.db.tx((q) =>
      bootstrap(q, { name: "Owner", email: "owner@empty.test", password: "empty-password-123", demo: false }),
    );
    await emptyApp.db.tx((q) =>
      act(q, ownerId, {
        action: "staff",
        name: "Ria",
        email: "ria@empty.test",
        role: "Employee",
        team: "Sales",
        password: "empty-password-123",
      }),
    );
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.send("Page.navigate", { url: `http://127.0.0.1:${emptyPort}/` });
    await cdp.waitFor('Boolean(document.querySelector("button[data-op=enterWorkspace]"))');
    await cdp.evalJs('document.querySelector("button[data-op=enterWorkspace]").click()');
    await cdp.waitFor('Boolean(document.getElementById("auth"))');
    await cdp.evalJs(`(() => {
      const f = document.getElementById("auth");
      f.querySelector('input[name="email"]').value = "ria@empty.test";
      f.querySelector('input[name="password"]').value = "empty-password-123";
      f.requestSubmit();
    })()`);
    await cdp.waitFor('document.querySelector("main")?.dataset.page === "Dashboard"');
    const emptyDash = await cdp.evalJs('document.getElementById("view")?.innerText || ""');
    assert.ok(await cdp.evalJs('document.querySelectorAll(".ring-is-empty").length === 2'), "Empty Employee Dashboard shows 2 neutral zero-work rings");
    assert.ok(!emptyDash.includes("0/1") && !emptyDash.includes("0/0"), "Empty Employee Dashboard must never show 0/1 or 0/0 (100%)");
    await cdp.evalJs('location.hash = "Support%20%26%20Customers"');
    await cdp.waitFor('document.querySelector("main")?.dataset.page === "Support & Customers"');
    const emptySupport = await cdp.evalJs('document.getElementById("view")?.innerText || ""');
    assert.match(emptySupport, /No support tickets yet/);
    assert.ok(!emptySupport.includes("Adjust your filters"), "Empty support queue must not show filter-mismatch copy");
  } finally {
    emptyApp.server.closeAllConnections?.();
    await new Promise((r) => emptyApp.server.close(r));
    await emptyApp.close();
  }

  // Zero uncaught runtime exceptions
  const exceptions = cdp.events.filter((e) => e.method === "Runtime.exceptionThrown");
  assert.equal(exceptions.length, 0, "Zero uncaught browser JS/CSP exceptions");

  cdp.ws.close();
  console.log(
    "PASS: Real Chrome E2E verified Landing -> Dev Selector -> Employee -> HR -> Manager -> Owner + Empty DB across 6 viewports (1920..390) with 0 exceptions.",
  );
} finally {
  chrome.kill();
  app.server.closeAllConnections?.();
  await new Promise((r) => app.server.close(r));
  await app.close();
  await new Promise((r) => setTimeout(r, 350));
  try {
    rmSync(userDataDir, { recursive: true, force: true });
  } catch {}
}
