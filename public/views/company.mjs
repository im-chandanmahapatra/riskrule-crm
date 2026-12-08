import { safe as h } from "../lib/ui-model.mjs";
import { companyState, companyTab, data } from "../core/state.mjs";
import { badge, date, money, moment } from "../lib/format.mjs";
import { btn, empty, inputField, opts, row, selectField, summaryStrip, table } from "../lib/html.mjs";

function formatBytes(bytesLike) {
  const bytes = Number(bytesLike || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function companyPlatformView() {
  const caps = data.capabilities || {};
  const sync = data.companySync || companyState.overview?.syncState || null;
  const orgSnapshots = data.companyOrgs || [];
  const userSnapshots = data.companyUsers || [];
  const subTabs = `<div class="pill-tabs" role="tablist" aria-label="RiskRule Company Platform">${[
    ["overview", "Platform Overview"],
    ["users", "Traders & Roles"],
    ["orgs", "Organizations (B2B)"],
    ["affiliates", "Company Affiliates"],
    ["brokers", "Brokers Monitor"],
    ["settings", "Platform Rules & Settings"],
  ]
    .map(
      ([id, label]) =>
        `<button type="button" role="tab" data-op="companyTab" data-id="${id}" aria-selected="${companyTab === id}">${h(label)}</button>`,
    )
    .join("")}</div>`;

  const syncBanner = `<section class="panel">
    <div class="section-head">
      <div>
        <h2>RiskRule Company Control Plane</h2>
        <p class="muted">${
          caps.companyBridgeConfigured
            ? "Connected to RiskRule_company /api/admin & /api/platform-rules"
            : "Configure RISKRULE_API_URL + SUPER_ADMIN credentials in .env to manage RiskRule_company live"
        }</p>
      </div>
      <div class="actions">
        ${badge(caps.companyBridgeConfigured ? "Active" : "Pending")}
        ${btn("Refresh View", "companyRefresh", "", false, "refresh")}
        ${btn("Sync Company Now", "companySyncNow", "", true, "sync")}
      </div>
    </div>
    ${
      sync
        ? `<p class="muted">Last sync: <strong>${h(moment(sync.lastSyncAt || sync.updatedAt))}</strong> · Status: ${badge(sync.lastStatus === "ok" ? "Confirmed" : "Failed")} · Users: <strong>${Number(sync.usersSynced || 0)}</strong> · Orgs: <strong>${Number(sync.orgsSynced || 0)}</strong> · Payments: <strong>${Number(sync.paymentsSynced || 0)}</strong> · Sync Tickets: <strong>${Number(sync.ticketsCreated || 0)}</strong>${sync.lastError ? ` · Error: ${h(sync.lastError)}` : ""}</p>`
        : `<p class="muted">No reconciliation run recorded yet. Click Sync Company Now once RiskRule_company credentials are configured.</p>`
    }
    ${companyState.error ? `<div class="banner is-burgundy" role="alert"><div><strong>Bridge notice</strong><p>${h(companyState.error)}</p></div></div>` : ""}
  </section>`;

  let body = "";
  if (companyTab === "users") {
    const users = companyState.users?.users || userSnapshots;
    body = `<section class="panel">
      <div class="section-head"><h2>Platform Traders &amp; Roles (${users.length})</h2></div>
      ${table(
        ["Trader", "Plan", "Role", "Trades / Net P&L", "Joined", "Manage Role"],
        users.map((u) => {
          const roleVal = u.role || "USER";
          const canChange = roleVal !== "SUPER_ADMIN";
          return row([
            `<strong>${h(u.fullName || u.email || "Trader")}</strong><small>${h(u.email || "")}${u.phoneNumber ? " · " + h(u.phoneNumber) : ""}</small>`,
            badge(u.plan || "FREE"),
            badge(roleVal),
            `${Number(u.totalTrades || 0)} · <span class="mono-code">${money(Math.round(Number(u.netPnl || 0)))}</span>`,
            u.createdAt ? date(String(u.createdAt).slice(0, 10)) : "—",
            canChange
              ? `<div class="actions"><select aria-label="Role for ${h(u.fullName || u.email || "user")}" data-company-user-role="${h(u.id)}">${opts([["USER", "USER"], ["SUB_ADMIN", "SUB_ADMIN"], ["ADMIN", "ADMIN"]], roleVal)}</select></div>`
              : `<span class="muted">Protected</span>`,
          ]);
        }),
        "No synced RiskRule_company traders yet.",
      )}
    </section>`;
  } else if (companyTab === "orgs") {
    const orgs = companyState.orgs?.organizations || orgSnapshots;
    body = `<section class="panel">
      <div class="section-head"><h2>B2B Training Organizations (${orgs.length})</h2></div>
      ${table(
        ["Organization", "Code", "Plan & Status", "Students / Staff", "Storage / AI", "Revenue", "Controls"],
        orgs.map((o) =>
          row([
            `<strong>${h(o.name)}</strong><small>${h(o.owner?.email || o.ownerEmail || "")}</small>`,
            `<span class="mono-code">${h(o.orgCode)}</span>`,
            `${badge(o.status)} <small>${h(o.planType)}</small>`,
            `${Number(o.activeStudents || 0)}/${Number(o.seatLimit || 0)} · ${Number(o.activeStaff || 0)}/${Number(o.staffLimit || 0)}`,
            `${formatBytes(o.storageUsedBytes)} / ${formatBytes(o.storageLimitBytes)} · ${Number(o.aiCreditsUsed || 0)}/${Number(o.aiCreditsLimit || 0)} AI`,
            `<span class="mono-code">${money(Math.round(Number(o.totalRevenueInr || 0)))}</span>`,
            `<div class="actions">${btn(o.status === "SUSPENDED" ? "Activate" : "Suspend", "companyOrgToggle", `${o.id}|${o.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED"}`, o.status === "SUSPENDED")}${btn("Quotas", "companyOrgQuotaDialog", o.id, "ghost")}</div>`,
          ]),
        ),
        "No organizations synced yet.",
      )}
    </section>`;
  } else if (companyTab === "affiliates") {
    const stats = companyState.affiliates?.stats || {};
    const list = companyState.affiliates?.affiliates || [];
    const payouts = companyState.affiliates?.payouts || [];
    body =
      summaryStrip([
        ["Platform Affiliates", Number(stats.totalAffiliates || list.length)],
        ["Total Clicks", Number(stats.totalClicks || 0)],
        ["Referred Signups", Number(stats.totalSignups || 0)],
        ["Pro Conversions", Number(stats.totalConversions || 0)],
        ["Commissions", money(Math.round(Number(stats.totalCommissions || 0)))],
        ["Pending Payouts", money(Math.round(Number(stats.pendingPayouts || 0)))],
      ]) +
      `<section class="panel">
        <div class="section-head"><h2>Company Affiliate Partners (${list.length})</h2></div>
        ${table(
          ["Partner", "Code", "Clicks / Signups / Paid", "Earned / Available", "Action"],
          list.map((a) =>
            row([
              `<strong>${h(a.fullName || "Partner")}</strong><small>${h(a.email || "")}</small>`,
              `<span class="mono-code">${h(a.referralCode || "NOT_SET")}</span>`,
              `${Number(a.clicks || 0)} / ${Number(a.signupsCount || 0)} / ${Number(a.conversionsCount || 0)}`,
              `${money(Math.round(Number(a.totalEarnings || 0)))} / <strong>${money(Math.round(Number(a.availableBalance || 0)))}</strong>`,
              btn("Direct Payout", "companyDirectPayoutDialog", `${a.id}|${a.fullName || a.email || "Partner"}|${Math.round(Number(a.availableBalance || 0))}`),
            ]),
          ),
          "Connect RiskRule company bridge to manage live platform affiliates.",
        )}
      </section>
      <section class="panel">
        <div class="section-head"><h2>Platform Payout Requests (${payouts.length})</h2></div>
        ${table(
          ["Affiliate", "Invoice", "Amount", "Method", "Status", "Actions"],
          payouts.map((p) =>
            row([
              `<strong>${h(p.affiliate?.fullName || "Partner")}</strong><small>${h(p.affiliate?.email || "")}</small>`,
              `<span class="mono-code">${h(p.invoiceId || "")}</span>`,
              `<span class="mono-code">${money(Math.round(Number(p.amount || 0)))}</span>`,
              h(p.payoutMethod || "Bank Transfer"),
              badge(p.status === "Paid" ? "Confirmed" : p.status),
              `<div class="actions">${p.status !== "Paid" ? btn("Mark Paid", "companyPayoutStatus", `${p.id}|Paid`, true) : ""}${p.status === "Pending" ? btn("Reject", "companyPayoutStatus", `${p.id}|Rejected`, "ghost") : ""}</div>`,
            ]),
          ),
          "No affiliate payout requests found.",
        )}
      </section>`;
  } else if (companyTab === "brokers") {
    const conns = companyState.brokers?.connections || [];
    const bStats = companyState.brokers?.stats || {};
    body =
      summaryStrip([
        ["Total Connections", Number(bStats.total || conns.length)],
        ["Active", Number(bStats.active || 0)],
        ["Inactive", Number(bStats.inactive || 0)],
      ]) +
      `<section class="panel">
        <div class="section-head"><h2>Trader Broker Connections (${conns.length})</h2></div>
        ${table(
          ["Trader", "Broker", "Client ID", "Status", "Last Synced"],
          conns.map((c) =>
            row([
              `<strong>${h(c.user?.fullName || c.user?.email || "Trader")}</strong><small>${h(c.user?.email || "")}</small>`,
              `<strong>${h(c.broker || "")}</strong>`,
              `<span class="mono-code">${h(c.clientId || "—")}</span>`,
              badge(c.isActive ? "Active" : "Paused"),
              c.lastSyncedAt ? h(moment(c.lastSyncedAt)) : "Never",
            ]),
          ),
          "Connect RiskRule company bridge to monitor trader broker sync health.",
        )}
      </section>`;
  } else if (companyTab === "settings") {
    const settings = companyState.settings?.settings || [];
    const rules = companyState.settings?.platformRules || [];
    body = `<div class="overview-grid">
      <section class="panel">
        <div class="section-head"><h2>RiskRule System Settings (${settings.length})</h2></div>
        <form id="company-setting-form" class="form-grid">
          ${inputField("Setting Key", "key", "", "text", 'required placeholder="e.g. maintenance_mode"')}
          ${inputField("Setting Value", "value", "", "text", 'required placeholder="e.g. false"')}
          <div class="actions"><button type="submit" class="btn primary">Save Company Setting</button></div>
        </form>
        ${table(
          ["Key", "Value", "Updated"],
          settings.map((s) =>
            row([
              `<span class="mono-code">${h(s.key)}</span>`,
              `<span class="mono-code">${h(String(s.value ?? ""))}</span>`,
              s.updatedAt ? h(moment(s.updatedAt)) : "—",
            ]),
          ),
          "Load Platform Rules & Settings when RiskRule_company bridge is connected.",
        )}
      </section>
      <section class="panel">
        <div class="section-head"><h2>Platform Trading Rules (${rules.length})</h2></div>
        <form id="company-platform-rule-form" class="form-grid">
          ${inputField("Rule Title", "title", "", "text", 'required maxlength="140"')}
          ${inputField("Category Key", "category", "risk", "text", 'required maxlength="60"')}
          ${inputField("Category Label", "categoryLabel", "Risk Discipline", "text", 'required maxlength="80"')}
          ${selectField("Badge", "badge", [["Essential", "Essential"], ["Recommended", "Recommended"], ["Pro", "Pro"]], "Essential")}
          ${inputField("Description", "description", "", "text", 'required maxlength="400"')}
          <div class="actions"><button type="submit" class="btn primary">Add Platform Rule</button></div>
        </form>
        ${table(
          ["Title", "Category", "Badge", ""],
          rules.slice(0, 20).map((r) =>
            row([
              `<strong>${h(r.title)}</strong><small>${h(r.description || "")}</small>`,
              h(r.categoryLabel || r.category || ""),
              badge(r.badge || "Essential"),
              btn("Delete", "companyRuleDelete", r.id, "ghost"),
            ]),
          ),
          "No platform rules loaded.",
        )}
      </section>
    </div>`;
  } else {
    const ov = companyState.overview || {};
    const stats = ov.stats || {};
    const rev = ov.revenue || {};
    body =
      summaryStrip([
        ["Platform Users", Number(stats.totalUsers ?? userSnapshots.length)],
        ["Synced Trades", Number(stats.totalTrades || 0)],
        ["Platform Net P&L", money(Math.round(Number(stats.totalPnl || 0)))],
        ["Active Brokers", Number(stats.activeBrokers || 0)],
        ["B2C Revenue", money(Math.round(Number(rev.b2c?.revenueInr || 0)))],
        ["B2B Org Revenue", money(Math.round(Number(rev.b2b?.revenueInr || 0)))],
      ]) +
      `<div class="overview-grid">
        <section class="panel">
          <div class="section-head"><h2>B2C &amp; B2B Revenue Summary</h2></div>
          ${table(
            ["Segment", "Captured Payments", "Revenue (INR)", "Extra"],
            [
              row(["Individual Traders (B2C)", Number(rev.b2c?.capturedPayments || 0), money(Math.round(Number(rev.b2c?.revenueInr || 0))), `${Number(stats.aiInsights || 0)} AI Insights`]),
              row(["Organizations (B2B)", Number(rev.b2b?.capturedPayments || 0), money(Math.round(Number(rev.b2b?.revenueInr || 0))), `${Number(rev.b2b?.totalOrganizations ?? orgSnapshots.length)} Orgs · ${Number(rev.b2b?.activeOrgSeats || 0)} Seats`]),
            ],
          )}
        </section>
        <section class="panel">
          <div class="section-head"><h2>Recent Company Activity</h2></div>
          ${table(
            ["Type", "Trader", "Detail", "When"],
            (ov.activity || []).slice(0, 8).map((a) =>
              row([
                badge(a.type || "event"),
                h(a.userName || "Trader"),
                h(a.description || ""),
                a.timestamp ? h(moment(a.timestamp)) : "—",
              ]),
            ),
            "Connect RiskRule company bridge to stream live signups and trades.",
          )}
        </section>
      </div>`;
  }

  return syncBanner + subTabs + body;
}
