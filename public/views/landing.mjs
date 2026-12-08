/* Minimal, Premium RiskRule CRM Landing Page & Development-Only Workspace Role Selector.
   Security invariant: Passwordless role selection is rendered ONLY when the server reports
   demoMode === true (isolated localhost in-memory demo). Production always routes to real auth. */
import { icon } from "../lib/icons.mjs";

export function landingPageView({ dark = false, demoMode = false } = {}) {
  return `<div class="landing-shell">
    <header class="landing-nav">
      <div class="landing-brand">
        <img src="/logo.png" alt="RiskRule">
        <span class="wordmark"><span class="w-1">RISK</span><span class="w-2">RULE</span><span class="w-badge">CRM</span></span>
      </div>
      <div class="actions">
        <button class="icon-btn" type="button" data-op="theme" aria-label="${dark ? "Switch to light mode" : "Switch to dark mode"}" title="${dark ? "Light mode" : "Dark mode"}">${icon(dark ? "sun" : "moon")}</button>
        <button class="btn primary" type="button" data-op="enterWorkspace">Enter Workspace ${icon("arrow")}</button>
      </div>
    </header>
    <main class="landing-main">
      <section class="landing-hero">
        <span class="landing-eyebrow">${icon("shield")}Internal Operations Platform · riskrule.in</span>
        <h1>Calm, structured customer support and team operations for RiskRule.</h1>
        <p>One unified workspace connecting permanent customer support history, HR lead allocation, internal team collaboration, Ask AI assistance, and executive visibility.</p>
        <div class="actions">
          <button class="btn primary" type="button" data-op="enterWorkspace">Enter Workspace ${icon("arrow")}</button>
          ${demoMode ? `<button class="btn secondary" type="button" data-op="openLoginForm">${icon("key")}Standard Sign In</button>` : ""}
        </div>
      </section>
      <section class="landing-pillars" aria-label="Workspace capabilities">
        <article class="pillar-card">
          <h3>${icon("ticket")}Support &amp; Customer 360°</h3>
          <p>Permanent Customer IDs (RR-C-XXXX) linked cleanly to every support ticket (RR-T-XXXX), chronological history, and Ask AI drafting.</p>
        </article>
        <article class="pillar-card">
          <h3>${icon("team")}HR &amp; Workload Operations</h3>
          <p>Team presence, shift attendance, manual &amp; bulk lead distribution, leave approvals, and personal quick notes.</p>
        </article>
        <article class="pillar-card">
          <h3>${icon("performance")}Executive Visibility</h3>
          <p>Real-time company health, legitimate recorded shift hours, employee performance timelines, and confidential complaint oversight.</p>
        </article>
      </section>
    </main>
    <footer class="landing-footer">
      <span>RiskRule CRM · Trade with discipline</span>
      <span>${demoMode ? "Local Isolated Demo Mode Active" : "Protected Production Authentication"}</span>
    </footer>
  </div>`;
}

export function workspaceSelectorView({ dark = false } = {}) {
  return `<div class="landing-shell">
    <header class="landing-nav">
      <div class="landing-brand">
        <img src="/logo.png" alt="RiskRule">
        <span class="wordmark"><span class="w-1">RISK</span><span class="w-2">RULE</span><span class="w-badge">CRM</span></span>
      </div>
      <div class="actions">
        <button class="btn ghost" type="button" data-op="backToLanding">Back</button>
        <button class="btn secondary" type="button" data-op="openLoginForm">${icon("key")}Email &amp; Password Login</button>
        <button class="icon-btn" type="button" data-op="theme" aria-label="${dark ? "Switch to light mode" : "Switch to dark mode"}" title="${dark ? "Light mode" : "Dark mode"}">${icon(dark ? "sun" : "moon")}</button>
      </div>
    </header>
    <main class="landing-main">
      <div class="dev-notice-banner" role="status">
        <span><strong>Development Preview Role Selector</strong> — Isolated in-memory demo database only. Disabled automatically in production; backend RBAC and authentication remain fully enforced.</span>
        <span class="badge info">Dev Mode Only</span>
      </div>
      <div>
        <h1>Choose a RiskRule CRM Workspace</h1>
        <p class="muted">Preview each role-tailored operational experience with pre-seeded RiskRule traders, tickets, HR records, and team channels.</p>
      </div>
      <section class="role-selector-grid" aria-label="Workspace roles">
        <article class="role-card">
          <span class="role-card-icon tone-powder">${icon("ticket")}</span>
          <h2>Employee Workspace</h2>
          <p>Customer support desk, permanent Customer 360° timelines, assigned leads, daily tasks, personal notes, and Ask AI.</p>
          <ul>
            <li>5-item simplified navigation</li>
            <li>Permanent RR-C-XXXX &amp; RR-T-XXXX IDs</li>
            <li>Quick Notes drawer &amp; Ask AI draft insertion</li>
          </ul>
          <a class="btn primary" href="/demo?as=employee">Enter Employee Workspace ${icon("arrow")}</a>
        </article>
        <article class="role-card">
          <span class="role-card-icon tone-sage">${icon("team")}</span>
          <h2>HR Workspace</h2>
          <p>Employee directory, attendance &amp; onboarding, manual &amp; bulk lead allocation, request approvals, and team operations.</p>
          <ul>
            <li>6-item HR operational navigation</li>
            <li>Bulk Lead Allocation &amp; AI Rules Contract</li>
            <li>Shared Personal Notes &amp; HR Ask AI</li>
          </ul>
          <a class="btn primary" href="/demo?as=hr">Enter HR Workspace ${icon("arrow")}</a>
        </article>
        <article class="role-card">
          <span class="role-card-icon tone-lavender">${icon("performance")}</span>
          <h2>Owner Workspace</h2>
          <p>Executive dashboard, clickable employee &amp; HR performance profiles, business analytics, and confidential complaints.</p>
          <ul>
            <li>5-item executive navigation</li>
            <li>Date-filtered People Performance &amp; recorded hours</li>
            <li>Confidential Complaints &amp; Governance Settings</li>
          </ul>
          <a class="btn primary" href="/demo?as=owner">Enter Owner Workspace ${icon("arrow")}</a>
        </article>
      </section>
      <div class="dev-manager-strip">
        <span>Need to review Team Supervision, Escalations &amp; Workload?</span>
        <a class="btn secondary" href="/demo?as=manager">Preview Manager Workspace ${icon("arrow")}</a>
      </div>
    </main>
    <footer class="landing-footer">
      <span>RiskRule CRM · Development Preview</span>
      <span>No production customer data is exposed in demo mode.</span>
    </footer>
  </div>`;
}
