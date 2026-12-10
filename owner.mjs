import { randomUUID } from "node:crypto";
import {
  now,
  today,
  fail,
  requireAccess,
  str,
  required,
  email,
  date,
  checkVersion,
} from "./validation.mjs";
import { computePerformanceMetrics, createSupportTicketRecord } from "./tickets.mjs";
import { processRiskRuleEvent } from "./riskrule-webhook.mjs";

const DEFAULT_SETTINGS = {
  slaUrgentHours: 2,
  slaHighHours: 4,
  slaMediumHours: 12,
  slaLowHours: 24,
  businessHours: "09:00–17:30 IST (Mon–Sat)",
  supportEmail: "support@riskrule.in",
};

export async function ownerState(
  q,
  me,
  users,
  leads,
  sales,
  tickets,
  tasks,
  employeeRequests,
  attendanceLogs,
  { cache = null } = {},
) {
  if (!["Owner", "Manager"].includes(me.role)) {
    return {
      ownerAnalytics: null,
      affiliates: [],
      affiliatePayouts: [],
      webhookDeliveries: [],
      workspaceSettings: DEFAULT_SETTINGS,
      companySync: null,
      companyOrgs: [],
      companyUsers: [],
      companyTransactions: [],
    };
  }

  const [rawAffiliates, rawPayouts, rawDeliveries, rawSettings, rawCompanyTx, syncRows, orgSnapshots, userSnapshots] =
    await Promise.all([
      q("SELECT * FROM affiliates ORDER BY partner_name ASC"),
      q("SELECT * FROM affiliate_payouts ORDER BY paid_on DESC, created_at DESC LIMIT 100"),
      me.role === "Owner"
        ? q("SELECT * FROM webhook_deliveries ORDER BY created_at DESC LIMIT 50")
        : Promise.resolve([]),
      cache
        ? cache.getReference("settings:all", () => q("SELECT * FROM workspace_settings"))
        : q("SELECT * FROM workspace_settings"),
      q("SELECT * FROM company_transactions WHERE status='captured' ORDER BY paid_on DESC LIMIT 500"),
      me.role === "Owner"
        ? q("SELECT * FROM company_sync_state WHERE id='default' LIMIT 1")
        : Promise.resolve([]),
      me.role === "Owner"
        ? q("SELECT * FROM company_org_snapshots ORDER BY created_at DESC LIMIT 100")
        : Promise.resolve([]),
      me.role === "Owner"
        ? q("SELECT * FROM company_user_snapshots ORDER BY created_at DESC LIMIT 100")
        : Promise.resolve([]),
    ]);

  const settings = { ...DEFAULT_SETTINGS };
  for (const row of rawSettings) {
    try {
      settings[row.key] = JSON.parse(row.value);
    } catch {
      settings[row.key] = row.value;
    }
  }

  const todayKey = today();
  const in7Days = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  const totalRevenue =
    sales.reduce((sum, s) => sum + Number(s.amount || 0), 0) +
    rawCompanyTx.reduce((sum, tx) => sum + Number(tx.amountInr || 0), 0);
  const revenue30d =
    sales
      .filter((s) => String(s.soldOn || "") >= thirtyDaysAgo)
      .reduce((sum, s) => sum + Number(s.amount || 0), 0) +
    rawCompanyTx
      .filter((tx) => String(tx.paidOn || "") >= thirtyDaysAgo)
      .reduce((sum, tx) => sum + Number(tx.amountInr || 0), 0);
  const activeLeads = leads.filter((l) => !l.archivedAt);
  const wonLeads = activeLeads.filter((l) => l.stage === "Won").length;
  const expiringSoon = activeLeads.filter(
    (l) =>
      l.planExpiresAt &&
      l.planExpiresAt >= todayKey &&
      l.planExpiresAt <= in7Days,
  );

  const supportPerf = computePerformanceMetrics(tickets, tasks, null);
  const escalatedTickets = tickets.filter((t) => t.status === "Escalated");
  const breachedTickets = tickets.filter((t) => t.slaState === "Breached");

  const ticketsByAssignee = new Map();
  for (const t of tickets) {
    if (!t.assigneeId) continue;
    let list = ticketsByAssignee.get(t.assigneeId);
    if (!list) {
      list = [];
      ticketsByAssignee.set(t.assigneeId, list);
    }
    list.push(t);
  }
  const agentLeaderboard = users
    .filter((u) => u.active && ["Employee", "Manager"].includes(u.role))
    .map((u) => {
      const empTks = ticketsByAssignee.get(u.id) || [];
      const perf = computePerformanceMetrics(empTks, tasks, u.id);
      return {
        id: u.id,
        name: u.name,
        role: u.role,
        team: u.team,
        availability: u.availability || "Available",
        ...perf,
      };
    })
    .sort((a, b) => b.resolvedCount - a.resolvedCount || b.slaCompliance - a.slaCompliance);

  // Affiliate metrics computed from real leads, sales & synced company transactions
  const saleByLead = new Map();
  for (const s of sales) {
    saleByLead.set(s.leadId, (saleByLead.get(s.leadId) || 0) + Number(s.amount || 0));
  }
  const txRevByRef = new Map();
  for (const tx of rawCompanyTx) {
    if (tx.leadId) {
      saleByLead.set(tx.leadId, (saleByLead.get(tx.leadId) || 0) + Number(tx.amountInr || 0));
    } else if (tx.referralCode) {
      const ref = tx.referralCode.toLowerCase();
      txRevByRef.set(ref, (txRevByRef.get(ref) || 0) + Number(tx.amountInr || 0));
    }
  }
  const leadsByRef = new Map();
  for (const l of leads) {
    if (!l.referralCode) continue;
    const ref = l.referralCode.toLowerCase();
    let list = leadsByRef.get(ref);
    if (!list) {
      list = [];
      leadsByRef.set(ref, list);
    }
    list.push(l);
  }
  const payoutsByAff = new Map();
  for (const p of rawPayouts) {
    payoutsByAff.set(p.affiliateId, (payoutsByAff.get(p.affiliateId) || 0) + Number(p.amountPaise || 0));
  }
  const affiliates = rawAffiliates.map((a) => {
    const codeKey = a.code.toLowerCase();
    const referred = leadsByRef.get(codeKey) || [];
    const paid = referred.filter((l) => l.stage === "Won");
    const txRev = txRevByRef.get(codeKey) || 0;
    const revenue = paid.reduce((sum, l) => sum + (saleByLead.get(l.id) || 0), 0) + txRev;
    const earnedInr = Math.round((revenue * Number(a.commissionPct || 0)) / 100);
    const paidOutInr = Math.round((payoutsByAff.get(a.id) || 0) / 100);
    return {
      ...a,
      signups: referred.length,
      conversions: paid.length,
      revenue,
      earnedInr,
      paidOutInr,
      pendingPayoutInr: Math.max(0, earnedInr - paidOutInr),
    };
  });

  const affById = new Map(affiliates.map((a) => [a.id, a]));
  const affiliatePayouts = rawPayouts.map((p) => ({
    ...p,
    partnerName: affById.get(p.affiliateId)?.partnerName || "Partner",
    affiliateCode: affById.get(p.affiliateId)?.code || "",
  }));

  const ownerAnalytics = {
    totalRevenue,
    revenue30d,
    confirmedUpgrades: sales.length + rawCompanyTx.length,
    totalTraders: activeLeads.length,
    conversionRate: activeLeads.length
      ? Math.round((wonLeads * 100) / activeLeads.length)
      : 0,
    expiringSoonCount: expiringSoon.length,
    expiringSoon: expiringSoon.slice(0, 10),
    support: supportPerf,
    escalatedCount: escalatedTickets.length,
    breachedCount: breachedTickets.length,
    openTicketsCount: tickets.filter(
      (t) => !["Resolved", "Closed"].includes(t.status),
    ).length,
    agentLeaderboard,
    hrSummary: {
      activeStaff: users.filter((u) => u.active).length,
      presentToday: attendanceLogs.filter(
        (a) =>
          a.workDate === todayKey &&
          ["Present", "Remote", "Late", "Half Day"].includes(a.status),
      ).length,
      pendingRequests: employeeRequests.filter((r) => r.status === "Pending")
        .length,
    },
    failedWebhooks: rawDeliveries.filter((d) => d.status === "failed").length,
  };

  return {
    ownerAnalytics,
    affiliates,
    affiliatePayouts,
    webhookDeliveries: rawDeliveries,
    workspaceSettings: settings,
    companySync: syncRows[0] || null,
    companyOrgs: orgSnapshots,
    companyUsers: userSnapshots,
    companyTransactions: rawCompanyTx.slice(0, 100),
  };
}

export async function changeOwner(q, me, users, x, log) {
  switch (x.action) {
    case "saveAffiliate": {
      requireAccess(["Owner", "Manager"].includes(me.role));
      const code = required(x.code, "Affiliate code").toUpperCase();
      const partnerName = required(x.partnerName, "Partner name");
      const mail = email(x.email || "");
      const phone = str(x.phone, 60);
      const commissionPct = Number(x.commissionPct ?? 20);
      if (!Number.isFinite(commissionPct) || commissionPct < 0 || commissionPct > 80)
        fail("Commission must be between 0% and 80%.");
      const upiOrBank = str(x.upiOrBank, 180);
      const status = x.status === "Paused" ? "Paused" : "Active";
      if (x.id) {
        await q(
          "UPDATE affiliates SET code=?,partner_name=?,email=?,phone=?,commission_pct=?,upi_or_bank=?,status=? WHERE id=?",
          code,
          partnerName,
          mail,
          phone,
          commissionPct,
          upiOrBank,
          status,
          x.id,
        );
        await log(q, me, "Updated affiliate", code);
        return { id: x.id };
      }
      const id = randomUUID();
      await q(
        "INSERT INTO affiliates(id,code,partner_name,email,phone,commission_pct,upi_or_bank,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
        id,
        code,
        partnerName,
        mail,
        phone,
        commissionPct,
        upiOrBank,
        status,
        now(),
      );
      await log(q, me, "Added affiliate partner", code);
      return { id };
    }

    case "recordAffiliatePayout": {
      requireAccess(["Owner", "Manager"].includes(me.role));
      const affiliateId = required(x.affiliateId, "Affiliate partner");
      const [aff] = await q("SELECT * FROM affiliates WHERE id=?", affiliateId);
      if (!aff) fail("Affiliate unavailable.", 404);
      const amountInr = Number(x.amountInr);
      if (!Number.isFinite(amountInr) || amountInr <= 0)
        fail("Enter a positive payout amount in INR.");
      const reference = required(x.reference, "UTR / Payment reference");
      const paidOn = x.paidOn ? date(x.paidOn) : today();
      const period = str(x.period, 20) || paidOn.slice(0, 7);
      const id = randomUUID();
      await q(
        "INSERT INTO affiliate_payouts(id,affiliate_id,period,amount_paise,reference,status,paid_on,actor_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
        id,
        aff.id,
        period,
        Math.round(amountInr * 100),
        reference,
        "Paid",
        paidOn,
        me.id,
        now(),
      );
      await log(q, me, "Recorded affiliate payout", aff.code, "", `₹${amountInr}`);
      return { id };
    }

    case "saveWorkspaceSettings": {
      requireAccess(me.role === "Owner");
      const pairs = {
        slaUrgentHours: Math.max(1, Math.min(72, Number(x.slaUrgentHours || 2))),
        slaHighHours: Math.max(1, Math.min(96, Number(x.slaHighHours || 4))),
        slaMediumHours: Math.max(1, Math.min(168, Number(x.slaMediumHours || 12))),
        slaLowHours: Math.max(1, Math.min(336, Number(x.slaLowHours || 24))),
        businessHours: str(x.businessHours, 120) || DEFAULT_SETTINGS.businessHours,
        supportEmail: email(x.supportEmail || DEFAULT_SETTINGS.supportEmail) || DEFAULT_SETTINGS.supportEmail,
      };
      const ts = now();
      for (const [k, v] of Object.entries(pairs)) {
        const exists = await q("SELECT key FROM workspace_settings WHERE key=?", k);
        if (exists.length) {
          await q(
            "UPDATE workspace_settings SET value=?,updated_by=?,updated_at=? WHERE key=?",
            JSON.stringify(v),
            me.id,
            ts,
            k,
          );
        } else {
          await q(
            "INSERT INTO workspace_settings(key,value,updated_by,updated_at) VALUES(?,?,?,?)",
            k,
            JSON.stringify(v),
            me.id,
            ts,
          );
        }
      }
      await log(q, me, "Updated workspace settings", "SLA & Support Config");
      return { settings: pairs };
    }

    case "retryWebhookDelivery": {
      requireAccess(me.role === "Owner");
      const [del] = await q(
        "SELECT * FROM webhook_deliveries WHERE id=?",
        x.id || "",
      );
      if (!del) fail("Webhook delivery unavailable.", 404);
      const payload = JSON.parse(del.payload || "{}");
      const ts = now();
      try {
        if (del.source === "support") {
          await createSupportTicketRecord(q, payload, me);
        } else if (del.source === "riskrule") {
          await processRiskRuleEvent(q, payload);
        }
        await q(
          "UPDATE webhook_deliveries SET status='processed',http_status=200,error_message='',retry_count=retry_count+1,updated_at=? WHERE id=?",
          ts,
          del.id,
        );
        await log(q, me, "Retried webhook delivery", del.source + ":" + del.eventType);
        return { retried: true };
      } catch (err) {
        await q(
          "UPDATE webhook_deliveries SET retry_count=retry_count+1,error_message=?,updated_at=? WHERE id=?",
          String(err.message || "Retry failed").slice(0, 400),
          ts,
          del.id,
        );
        fail("Retry failed: " + err.message);
      }
    }

    case "mergeLeads": {
      requireAccess(["Owner", "Manager"].includes(me.role));
      const primaryId = required(x.primaryId, "Primary trader");
      const duplicateId = required(x.duplicateId, "Duplicate trader");
      if (primaryId === duplicateId) fail("Select two different traders to merge.");
      const [primary] = await q("SELECT * FROM leads WHERE id=?", primaryId);
      const [dup] = await q("SELECT * FROM leads WHERE id=?", duplicateId);
      if (!primary || !dup) fail("Trader record unavailable.", 404);
      if (x.primaryVersion !== undefined) checkVersion(primary, x.primaryVersion);
      if (x.duplicateVersion !== undefined) checkVersion(dup, x.duplicateVersion);
      const openHolds = await q(
        "SELECT lead_id FROM reservations WHERE lead_id IN (?,?) AND status IN ('Pending','Approved')",
        primary.id,
        dup.id,
      );
      if (new Set(openHolds.map((r) => r.leadId)).size > 1) {
        fail("Resolve one of the open deal holds before merging.", 409);
      }
      await q("UPDATE activities SET lead_id=? WHERE lead_id=?", primary.id, dup.id);
      await q("UPDATE assignments SET lead_id=? WHERE lead_id=?", primary.id, dup.id);
      await q("UPDATE tasks SET lead_id=? WHERE lead_id=?", primary.id, dup.id);
      await q("UPDATE support_tickets SET lead_id=? WHERE lead_id=?", primary.id, dup.id);
      await q("UPDATE whatsapp_messages SET lead_id=? WHERE lead_id=?", primary.id, dup.id);
      await q("UPDATE reservations SET lead_id=? WHERE lead_id=?", primary.id, dup.id);
      await q("UPDATE sales SET lead_id=? WHERE lead_id=?", primary.id, dup.id);
      await q(
        "UPDATE leads SET phone=?,email=?,interest=?,primary_broker=?,trader_segment=?,referral_code=?,riskrule_user_id=?,version=version+1 WHERE id=?",
        primary.phone || dup.phone,
        primary.email || dup.email,
        primary.interest || dup.interest,
        primary.primaryBroker || dup.primaryBroker || "",
        primary.traderSegment || dup.traderSegment || "",
        primary.referralCode || dup.referralCode || "",
        primary.riskruleUserId || dup.riskruleUserId || null,
        primary.id,
      );
      await q("DELETE FROM leads WHERE id=?", dup.id);
      await log(q, me, "Merged duplicate trader", primary.name, dup.name, primary.name);
      return { mergedInto: primary.id };
    }

    case "archiveLead": {
      requireAccess(["Owner", "Manager"].includes(me.role));
      const [l] = await q("SELECT * FROM leads WHERE id=?", x.leadId || "");
      if (!l) fail("Trader unavailable.", 404);
      const archived = x.restore ? "" : now();
      await q(
        "UPDATE leads SET archived_at=?,version=version+1 WHERE id=?",
        archived,
        l.id,
      );
      await log(q, me, x.restore ? "Restored trader" : "Archived trader", l.name);
      return {};
    }

    case "exportTraderData": {
      requireAccess(me.role === "Owner");
      const [l] = await q("SELECT * FROM leads WHERE id=?", x.leadId || "");
      if (!l) fail("Trader unavailable.", 404);
      const [acts, tks, tsks, deals, wa] = await Promise.all([
        q("SELECT * FROM activities WHERE lead_id=? ORDER BY at DESC", l.id),
        q("SELECT * FROM support_tickets WHERE lead_id=? ORDER BY created_at DESC", l.id),
        q("SELECT * FROM tasks WHERE lead_id=?", l.id),
        q("SELECT * FROM sales WHERE lead_id=?", l.id),
        q("SELECT * FROM whatsapp_messages WHERE lead_id=?", l.id),
      ]);
      await log(q, me, "Exported trader PII (DPDP)", l.name);
      return {
        exportData: {
          exportedAt: now(),
          trader: l,
          activities: acts,
          supportTickets: tks,
          tasks: tsks,
          sales: deals,
          whatsappMessages: wa,
        },
      };
    }

    case "eraseTraderPii": {
      requireAccess(me.role === "Owner");
      if (String(x.confirm || "").trim() !== "ERASE")
        fail("Type ERASE to confirm permanent PII anonymization.");
      const [l] = await q("SELECT * FROM leads WHERE id=?", x.leadId || "");
      if (!l) fail("Trader unavailable.", 404);
      const redactedName = "Erased Trader #" + l.id.slice(0, 6);
      const ts = now();
      await q(
        "UPDATE leads SET name=?,email='',phone='',interest='',message='',riskrule_user_id=NULL,referral_code='',archived_at=?,version=version+1 WHERE id=?",
        redactedName,
        ts,
        l.id,
      );
      await q(
        "UPDATE activities SET note='[PII Erased under DPDP]' WHERE lead_id=?",
        l.id,
      );
      await q(
        "UPDATE whatsapp_messages SET sender='erased' WHERE lead_id=?",
        l.id,
      );
      await q(
        "UPDATE support_tickets SET customer_name=?,customer_email='',customer_phone='',description='[PII Erased under DPDP]' WHERE lead_id=?",
        redactedName,
        l.id,
      );
      await log(q, me, "Erased trader PII (DPDP)", redactedName);
      return { erased: true, redactedName };
    }

    default:
      fail("Unknown owner action.");
  }
}
