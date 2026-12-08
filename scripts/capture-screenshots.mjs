/* Captures real headless Chrome PNG screenshots across every RiskRule CRM panel & workflow.
   Saves directly into the conversation artifacts directory for visual inspection. */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { makeServer } from "../server.mjs";
import { act, bootstrap } from "../crm.mjs";

const outDir =
  process.argv[2] ||
  "C:\\Users\\HP\\.gemini\\antigravity\\brain\\5198f2e5-403c-44e5-97c6-f95bb4870912\\screenshots";
mkdirSync(outDir, { recursive: true });

const chromePath = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
].find((p) => p && existsSync(p));

if (!chromePath) {
  console.error("Chrome/Edge not found.");
  process.exit(1);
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
        ws.addEventListener("message", (ev) => {
          const msg = JSON.parse(String(ev.data));
          if (msg.id && pending.has(msg.id)) {
            const { resolve, reject } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message));
            else resolve(msg.result);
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
            throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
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
        const snap = async (filename) => {
          await new Promise((r) => setTimeout(r, 250));
          const { data } = await send("Page.captureScreenshot", { format: "png" });
          const dest = join(outDir, filename);
          writeFileSync(dest, Buffer.from(data, "base64"));
          console.log("Captured:", dest);
        };
        return { ws, send, evalJs, waitFor, snap };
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
const debugPort = 9300 + Math.floor(Math.random() * 400);
const userDataDir = mkdtempSync(join(tmpdir(), "riskrule-shot-"));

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

  // 01. Landing Page
  await cdp.send("Page.navigate", { url: base + "/" });
  await cdp.waitFor('Boolean(document.querySelector(".landing-hero h1"))');
  await cdp.snap("01-landing-page.png");

  // 02. Development Workspace Selector
  await cdp.evalJs('document.querySelector(\'button[data-op="enterWorkspace"]\').click()');
  await cdp.waitFor('Boolean(document.querySelector(".role-selector-grid"))');
  await cdp.snap("02-dev-workspace-selector.png");

  // 03. Employee Dashboard
  await cdp.send("Page.navigate", { url: base + "/demo?as=employee" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Dashboard"');
  await cdp.snap("03-employee-dashboard.png");

  // 04. Support & Customers -> Tickets
  await cdp.evalJs('location.hash = "Support%20%26%20Customers"');
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Support & Customers"');
  await cdp.snap("04-employee-support-tickets.png");

  // 05. Customer 360 Profile (Chandan)
  await cdp.evalJs(`(() => {
    const input = document.querySelector("#global-search input");
    input.value = "Chandan";
    document.querySelector("#global-search").requestSubmit();
  })()`);
  await cdp.waitFor('document.getElementById("view")?.textContent.includes("RR-C-")');
  await cdp.snap("05-employee-customer-360.png");

  // 06. Ask AI
  await cdp.evalJs('location.hash = "Ask%20AI"');
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Ask AI"');
  await cdp.evalJs('document.querySelector(\'button[data-op="quickAsk"]\').click()');
  await cdp.waitFor('document.getElementById("view")?.textContent.includes("Suggested Customer Response Draft")');
  await cdp.snap("06-employee-ask-ai.png");

  // 07. Personal Quick Notes Drawer
  await cdp.evalJs('document.querySelector(\'button[data-op="toggleNotes"]\').click()');
  await cdp.waitFor('Boolean(document.querySelector(".notes-drawer"))');
  await cdp.evalJs('document.querySelector(\'button[data-op="newPersonalNote"]\').click()');
  await cdp.waitFor('Boolean(document.getElementById("personal-note-form"))');
  await cdp.evalJs(`(() => {
    const f = document.getElementById("personal-note-form");
    f.querySelector('input[name="title"]').value = "Dhan Sync Checklist — Chandan";
    f.querySelector('textarea[name="body"]').value = "1. Verify OAuth token refresh after 06:00 IST.\\n2. Confirm NIFTY fills re-sync.";
    f.requestSubmit();
  })()`);
  await cdp.waitFor('document.querySelector(".notes-drawer")?.textContent.includes("Dhan Sync Checklist")');
  await cdp.snap("07-employee-personal-notes.png");

  // 08. HR Dashboard
  await cdp.send("Page.navigate", { url: base + "/demo?as=hr" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Dashboard"');
  await cdp.snap("08-hr-dashboard.png");

  // 09. HR Lead Bulk Allocation (15 leads -> 4 / 5 / 6)
  await cdp.evalJs('location.hash = "Lead%20Management"');
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Lead Management"');
  await cdp.evalJs('document.querySelector(\'button[data-op="hrLeadTab"][data-id="allocate"]\').click()');
  await cdp.waitFor('Boolean(document.getElementById("hr-bulk-quota-form"))');
  await cdp.evalJs(`(() => {
    const inputs = [...document.querySelectorAll('#hr-bulk-quota-form input[type="number"]')];
    [4, 5, 6].forEach((val, i) => {
      if (inputs[i]) {
        inputs[i].value = String(val);
        inputs[i].dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
  })()`);
  await cdp.waitFor('document.getElementById("bulk-quota-summary")?.textContent.includes("Allocated: 15")');
  await cdp.snap("09-hr-lead-bulk-allocation.png");

  // 10. Manager Workspace
  await cdp.send("Page.navigate", { url: base + "/demo?as=manager" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Overview"');
  assert.match(await cdp.evalJs('document.body.innerText'), /Team Supervision/);
  await cdp.snap("10-manager-workspace.png");

  // 11. Owner Executive Dashboard
  await cdp.send("Page.navigate", { url: base + "/demo?as=owner" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Overview"');
  await cdp.snap("11-owner-dashboard.png");

  // 12. Owner People Performance Detail
  await cdp.evalJs('location.hash = "People"');
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "People"');
  await cdp.snap("12-owner-people-performance.png");

  // 13. Team & Complaints
  await cdp.evalJs('location.hash = "Team%20%26%20Complaints"');
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Team & Complaints"');
  await cdp.snap("13-team-and-complaints.png");

  // 14. Structured Employee Settings (Appearance / Profile)
  await cdp.send("Page.navigate", { url: base + "/demo?as=employee" });
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Dashboard"');
  await cdp.evalJs('location.hash = "Settings"');
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Settings"');
  await cdp.snap("14-employee-settings.png");

  // 15. Employee Dashboard in Deep Ink Dark Mode
  await cdp.evalJs('document.querySelector(\'button[data-op="theme"]\').click()');
  await cdp.evalJs('location.hash = "Dashboard"');
  await cdp.waitFor('document.querySelector("main")?.dataset.page === "Dashboard"');
  await cdp.snap("15-employee-dark-mode.png");
  await cdp.evalJs('document.querySelector(\'button[data-op="theme"]\').click()');

  // 16. Empty-DB Employee Dashboard (neutral zero-work state verification)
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
    await cdp.snap("16-employee-empty-state.png");

    // 17. Collapsed Sidebar state (1440px)
    await cdp.evalJs('document.querySelector(\'button[data-op="toggleSidebar"]\').click()');
    await cdp.waitFor('document.querySelector(".shell")?.classList.contains("is-collapsed")');
    await cdp.snap("17-sidebar-collapsed.png");
    await cdp.evalJs('document.querySelector(\'button[data-op="toggleSidebar"]\').click()');

    // 18. Mobile Navigation Drawer Open (390x844)
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await new Promise((r) => setTimeout(r, 120));
    await cdp.evalJs('document.querySelector(\'button[data-op="menu"]\').click()');
    await cdp.waitFor('document.querySelector(".shell")?.classList.contains("menu-open")');
    await cdp.snap("18-mobile-nav-open.png");

    // 19. Login Screen (1440x900)
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.evalJs('document.querySelector(\'button[data-op="logout"]\').click()');
    await cdp.waitFor('Boolean(document.getElementById("auth"))');
    await cdp.snap("19-login-page.png");
  } finally {
    emptyApp.server.closeAllConnections?.();
    await new Promise((r) => emptyApp.server.close(r));
    await emptyApp.close();
  }

  cdp.ws.close();
  console.log("PASS: Captured all 19 screenshots cleanly.");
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
