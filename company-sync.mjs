import { randomUUID } from "node:crypto";
import { fail, now, today, str } from "./validation.mjs";
import { ensureCustomer } from "./customers.mjs";
import { createSupportTicketRecord } from "./tickets.mjs";

function safeEmail(raw) {
  const v = String(raw || "").trim().toLowerCase().slice(0, 250);
  return v && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : "";
}

/**
 * Reconciles live RiskRule_company data into CRM_RISKRULE tables (customers, leads,
 * affiliates, affiliate_payouts, company_transactions, support_tickets, snapshots)
 * idempotently without modifying RiskRule_company.
 */
export function hasCompanyCoreDbConfig(env = process.env) {
  return Boolean(String(env.RISKRULE_CORE_DATABASE_URL || "").trim());
}

export async function openReadOnlyCorePool(env = process.env) {
  const url = String(env.RISKRULE_CORE_DATABASE_URL || "").trim();
  if (!url) return null;
  if (!/^postgres(?:ql)?:\/\//.test(url)) {
    throw new Error("RISKRULE_CORE_DATABASE_URL must be a postgres:// or postgresql:// URI.");
  }
  const { Pool } = await import("pg");
  const sslDisabled = /sslmode=disable/i.test(url);
  const pool = new Pool({
    connectionString: url,
    max: 3,
    idleTimeoutMillis: 10000,
    connectionTimeoutMillis: 10000,
    statement_timeout: 15000,
    ...(sslDisabled ? {} : { ssl: { rejectUnauthorized: env.CRM_PG_REJECT_UNAUTHORIZED !== "0" } }),
  });
  pool.on("error", () => {});
  return pool;
}

function isProductUser(user) {
  return String(user?.role || "USER").trim().toUpperCase() === "USER";
}

async function upsertCustomerAndLead(q, trader) {
  const ts = now();
  const userId = str(trader.id || "", 120);
  const mail = safeEmail(trader.email || "");
  const phone = str(trader.phoneNumber || "", 60);
  const name = str(trader.fullName || "", 150) || (mail ? mail.split("@")[0] : "RiskRule Trader");
  const broker = str(trader.primaryBroker || "", 120);
  const plan = String(trader.plan || "FREE").toUpperCase();
  const planStatus = plan === "FREE" ? "Free" : "Active";
  const stage = plan === "FREE" ? "New enquiry" : "Won";

  const customer = await ensureCustomer(q, {
    riskruleUserId: userId,
    name,
    email: mail,
    phone,
    broker,
  });

  const [existingLead] = userId
    ? await q("SELECT * FROM leads WHERE riskrule_user_id=? OR customer_id=? LIMIT 1", userId, customer.id)
    : mail
      ? await q("SELECT * FROM leads WHERE customer_id=? OR LOWER(email)=LOWER(?) LIMIT 1", customer.id, mail)
      : await q("SELECT * FROM leads WHERE customer_id=? LIMIT 1", customer.id);

  if (existingLead) {
    const [codeTaken] = customer.customerCode
      ? await q("SELECT id FROM leads WHERE customer_code=? AND id<>?", customer.customerCode, existingLead.id)
      : [];
    await q(
      `UPDATE leads SET
        customer_id = COALESCE(customer_id, ?),
        customer_code = COALESCE(customer_code, ?),
        riskrule_user_id = COALESCE(riskrule_user_id, ?),
        name = CASE WHEN name='' THEN ? ELSE name END,
        phone = CASE WHEN phone='' THEN ? ELSE phone END,
        primary_broker = CASE WHEN ?<>'' THEN ? ELSE primary_broker END,
        broker_connected = CASE WHEN ?<>'' THEN 1 ELSE broker_connected END,
        plan_status = ?,
        stage = CASE WHEN ?='Won' AND stage NOT IN ('Won','Lost') THEN 'Won' ELSE stage END,
        referral_code = CASE WHEN referral_code='' AND ?<>'' THEN ? ELSE referral_code END,
        version = version + 1
      WHERE id=?`,
      customer.id,
      codeTaken ? null : customer.customerCode,
      userId || null,
      name,
      phone,
      broker,
      broker,
      broker,
      planStatus,
      stage,
      str(trader.referredByCode || "", 60).toUpperCase(),
      str(trader.referredByCode || "", 60).toUpperCase(),
      existingLead.id,
    );
    return { customerId: customer.id, leadId: existingLead.id, created: false };
  }

  const [codeOwner] = customer.customerCode
    ? await q("SELECT id FROM leads WHERE customer_code=?", customer.customerCode)
    : [];
  const leadCustomerCode = codeOwner ? null : customer.customerCode;

  const leadId = randomUUID();
  const refCode = str(trader.referredByCode || "", 60).toUpperCase();
  await q(
    `INSERT INTO leads(
      id,name,email,phone,source,source_id,private,assignee_id,plot_id,stage,next_action,due,
      interest,message,created_at,customer_code,customer_id,trader_segment,primary_broker,
      broker_connected,referral_code,riskrule_user_id,plan_status
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    leadId,
    name,
    mail,
    phone,
    refCode ? "Referral (/r/)" : "riskrule.in",
    userId ? `riskrule:${userId}` : null,
    0,
    null,
    null,
    stage,
    stage === "Won" ? "" : "Welcome & broker setup",
    stage === "Won" ? "" : today(),
    plan !== "FREE" ? `Plan: ${plan}` : "",
    "",
    trader.createdAt ? new Date(trader.createdAt).toISOString() : ts,
    leadCustomerCode,
    customer.id,
    str(trader.segment || "", 80),
    broker,
    broker ? 1 : 0,
    refCode,
    userId || null,
    planStatus,
  );
  return { customerId: customer.id, leadId, created: true };
}

export async function recordCompanyTransaction(q, txInput) {
  const extRef = str(txInput.externalRef || "", 160);
  if (!extRef) return false;
  const existing = await q("SELECT id FROM company_transactions WHERE external_ref=?", extRef);
  if (existing.length) return false;

  const amountInr = Math.max(0, Number(txInput.amountInr || 0));
  const ts = now();
  const paidOn = str(txInput.paidOn || "", 20) || today();
  await q(
    `INSERT INTO company_transactions(
      id,external_ref,source,kind,customer_id,lead_id,riskrule_user_id,organization_id,
      plan_code,billing_cycle,amount_inr,currency,referral_code,status,paid_on,created_at
    ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    randomUUID(),
    extRef,
    str(txInput.source || "riskrule.in", 80),
    str(txInput.kind || "b2c_payment", 40),
    txInput.customerId || null,
    txInput.leadId || null,
    str(txInput.riskruleUserId || "", 120),
    str(txInput.organizationId || "", 120),
    str(txInput.planCode || "", 80),
    str(txInput.billingCycle || "", 40),
    amountInr,
    str(txInput.currency || "INR", 12),
    str(txInput.referralCode || "", 60).toUpperCase(),
    str(txInput.status || "captured", 40),
    paidOn,
    ts,
  );
  return true;
}

export function createCompanySync({ db, bridge, env = process.env, readOnlyPool = null }) {
  let running = null;

  async function pullFromBridge() {
    const users = [];
    let page = 1;
    while (page <= 10) {
      const res = await bridge.listUsers({ page, limit: 100 });
      const batch = res?.users || [];
      users.push(...batch);
      if (users.length >= Number(res?.total || 0) || batch.length < 100) break;
      page++;
    }

    const orgs = [];
    page = 1;
    while (page <= 10) {
      const res = await bridge.listOrganizations({ page, pageSize: 100 });
      const batch = res?.organizations || [];
      orgs.push(...batch);
      if (orgs.length >= Number(res?.total || 0) || batch.length < 100) break;
      page++;
    }

    const affiliates = [];
    page = 1;
    while (page <= 10) {
      const res = await bridge.listAffiliates({ page, limit: 50 });
      const batch = res?.affiliates || [];
      affiliates.push(...batch);
      if (page >= Number(res?.totalPages || 1) || batch.length === 0) break;
      page++;
    }

    const payoutsRes = await bridge.listAffiliatePayouts({ page: 1, limit: 50, status: "ALL" }).catch(() => ({ payouts: [] }));
    const brokersRes = await bridge.listBrokers().catch(() => ({ connections: [] }));
    const referralsRes = await bridge.listAffiliateReferrals({ page: 1, limit: 50 }).catch(() => ({ referrals: [] }));

    return {
      users,
      orgs,
      affiliates,
      payouts: payoutsRes?.payouts || [],
      brokers: brokersRes?.connections || [],
      referrals: referralsRes?.referrals || [],
    };
  }

  async function pullFromCoreDb(pool, includeEntities = false) {
    if (!pool) return { payments: [], orgPayments: [], syncFailures: [], users: [], orgs: [], brokers: [], affiliates: [], payouts: [], referrals: [] };
    const [paymentsRes, orgPaymentsRes, failuresRes, usersRes, orgsRes, brokersRes, affRes, payoutsRes] = await Promise.all([
      pool.query(`
        SELECT p.id, p.user_id, p.razorpay_payment_id, p.razorpay_order_id, p.amount, p.currency,
               p.plan_type, p.billing_cycle, p.status, p.created_at,
               u.email, u.full_name, u.phone_number, r.referral_code AS referred_by_code
        FROM public.payments p
        JOIN public.users u ON u.id = p.user_id
        LEFT JOIN public.users r ON r.id = u.referred_by_id
        WHERE p.status = 'captured'
        ORDER BY p.created_at DESC
        LIMIT 250
      `),
      pool.query(`
        SELECT op.id, op.organization_id, op.paid_by_user_id, op.razorpay_payment_id, op.razorpay_order_id,
               op.amount, op.currency, op.plan_type, op.billing_cycle, op.seat_count, op.payment_kind,
               op.status, op.created_at, o.name AS org_name, o.org_code, u.email, u.full_name
        FROM public.org_payments op
        JOIN public.organizations o ON o.id = op.organization_id
        LEFT JOIN public.users u ON u.id = op.paid_by_user_id
        WHERE op.status = 'captured'
        ORDER BY op.created_at DESC
        LIMIT 250
      `),
      pool.query(`
        SELECT n.id, n.user_id, n.title, n.description, n.created_at,
               u.email, u.full_name, u.phone_number
        FROM public.notifications n
        JOIN public.users u ON u.id = n.user_id
        WHERE n.title = 'Trade Sync Failed' AND n.created_at >= NOW() - INTERVAL '7 days'
        ORDER BY n.created_at DESC
        LIMIT 50
      `),
      includeEntities
        ? pool.query(`
            SELECT u.id, u.email, u.full_name AS "fullName", u.phone_number AS "phoneNumber",
                   u.role, u.plan, u.referral_code AS "referralCode", u.created_at AS "createdAt",
                   r.referral_code AS "referredByCode",
                   COUNT(t.id)::int AS "totalTrades",
                   COALESCE(SUM(t.net_pnl), 0)::float AS "netPnl"
            FROM public.users u
            LEFT JOIN public.users r ON r.id = u.referred_by_id
            LEFT JOIN public.trades t ON t.user_id = u.id
            GROUP BY u.id, r.referral_code
            ORDER BY u.created_at DESC
            LIMIT 500
          `)
        : Promise.resolve({ rows: [] }),
      includeEntities
        ? pool.query(`
            SELECT o.id, o.name, o.org_code AS "orgCode", o.status, o.plan_type AS "planType",
                   o.seat_limit AS "seatLimit", o.staff_limit AS "staffLimit",
                   o.storage_used_bytes::text AS "storageUsedBytes", o.storage_limit_bytes::text AS "storageLimitBytes",
                   o.ai_credits_used AS "aiCreditsUsed", o.ai_credits_limit AS "aiCreditsLimit",
                   o.trial_ends_at AS "trialEndsAt", o.created_at AS "createdAt",
                   u.email AS "ownerEmail", u.full_name AS "ownerName",
                   (SELECT COUNT(*)::int FROM public.organization_members m WHERE m.organization_id=o.id AND m.role='STUDENT' AND m.status='ACTIVE') AS "activeStudents",
                   (SELECT COUNT(*)::int FROM public.organization_members m WHERE m.organization_id=o.id AND m.role<>'STUDENT' AND m.status='ACTIVE') AS "activeStaff",
                   COALESCE((SELECT SUM(op.amount)::float / 100 FROM public.org_payments op WHERE op.organization_id=o.id AND op.status='captured'), 0) AS "totalRevenueInr"
            FROM public.organizations o
            LEFT JOIN public.users u ON u.id = o.owner_id
            ORDER BY o.created_at DESC
            LIMIT 250
          `)
        : Promise.resolve({ rows: [] }),
      includeEntities
        ? pool.query(`
            SELECT b.broker, u.email
            FROM public.broker_connections b
            JOIN public.users u ON u.id = b.user_id
            WHERE b.is_active = true
          `)
        : Promise.resolve({ rows: [] }),
      includeEntities
        ? pool.query(`
            SELECT u.id, u.email, u.full_name AS "fullName", u.referral_code AS "referralCode",
                   u.flow_preferences AS "flowPreferences", u.created_at AS "createdAt"
            FROM public.users u
            WHERE u.referral_code IS NOT NULL OR u.affiliate_clicks > 0
            ORDER BY u.created_at DESC
            LIMIT 250
          `)
        : Promise.resolve({ rows: [] }),
      includeEntities
        ? pool.query(`
            SELECT id, affiliate_id AS "affiliateId", amount, status, invoice_id AS "invoiceId",
                   payout_method AS "payoutMethod", created_at AS "createdAt"
            FROM public.affiliate_payouts
            ORDER BY created_at DESC
            LIMIT 100
          `)
        : Promise.resolve({ rows: [] }),
    ]);
    return {
      payments: paymentsRes.rows || [],
      orgPayments: orgPaymentsRes.rows || [],
      syncFailures: failuresRes.rows || [],
      users: usersRes.rows || [],
      orgs: orgsRes.rows || [],
      brokers: (brokersRes.rows || []).map((b) => ({ broker: b.broker, user: { email: b.email } })),
      affiliates: (affRes.rows || []).map((a) => ({ ...a, bankDetails: a.flowPreferences?.bankDetails || null })),
      payouts: payoutsRes.rows || [],
      referrals: (usersRes.rows || [])
        .filter((u) => u.referredByCode)
        .map((u) => ({ email: u.email, referrer: { referralCode: u.referredByCode } })),
    };
  }

  async function reconcile() {
    if (!bridge?.isConfigured() && !readOnlyPool) {
      fail("Neither RiskRule company API bridge nor RISKRULE_CORE_DATABASE_URL is configured.", 503);
    }

    const useBridge = Boolean(bridge?.isConfigured());
    const dbData = await pullFromCoreDb(readOnlyPool, !useBridge);
    const apiData = useBridge
      ? await pullFromBridge()
      : {
          users: dbData.users,
          orgs: dbData.orgs,
          affiliates: dbData.affiliates,
          payouts: dbData.payouts,
          brokers: dbData.brokers,
          referrals: dbData.referrals,
        };

    const brokerByEmail = new Map();
    for (const b of apiData.brokers) {
      const mail = String(b.user?.email || "").toLowerCase();
      if (!mail) continue;
      const list = brokerByEmail.get(mail) || [];
      list.push(b.broker);
      brokerByEmail.set(mail, list);
    }

    const referredByEmail = new Map();
    for (const r of apiData.referrals) {
      if (r.email && r.referrer?.referralCode) {
        referredByEmail.set(String(r.email).toLowerCase(), String(r.referrer.referralCode).toUpperCase());
      }
    }

    const ts = now();
    const counts = { usersSynced: 0, orgsSynced: 0, paymentsSynced: 0, ticketsCreated: 0 };
    const userMap = new Map();

    // Transaction 1: Sync platform user snapshots & product customer/lead records (skip admin roles from sales leads)
    await db.tx(async (q) => {
      for (const u of apiData.users) {
        const mail = String(u.email || "").toLowerCase();
        const brokers = brokerByEmail.get(mail) || [];
        if (isProductUser(u)) {
          const resolved = await upsertCustomerAndLead(q, {
            ...u,
            primaryBroker: brokers[0] || "",
            referredByCode: referredByEmail.get(mail) || "",
          });
          userMap.set(u.id, resolved);
        }
        counts.usersSynced++;

        await q(
          `INSERT INTO company_user_snapshots(
            id,email,full_name,phone_number,role,plan,total_trades,net_pnl,referral_code,broker_names,created_at,synced_at
          ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET
            email=excluded.email,
            full_name=excluded.full_name,
            phone_number=excluded.phone_number,
            role=excluded.role,
            plan=excluded.plan,
            total_trades=excluded.total_trades,
            net_pnl=excluded.net_pnl,
            referral_code=CASE WHEN excluded.referral_code<>'' THEN excluded.referral_code ELSE company_user_snapshots.referral_code END,
            broker_names=excluded.broker_names,
            synced_at=excluded.synced_at`,
          u.id,
          mail,
          str(u.fullName || "", 150),
          str(u.phoneNumber || "", 60),
          str(u.role || "USER", 40),
          str(u.plan || "FREE", 40),
          Number(u.totalTrades || 0),
          Number(u.netPnl || 0),
          str(u.referralCode || "", 60).toUpperCase(),
          brokers.join(", "),
          u.createdAt ? new Date(u.createdAt).toISOString() : ts,
          ts,
        );
      }
    });

    // Transaction 2: Sync B2B organizations, affiliates, and payouts
    await db.tx(async (q) => {
      for (const o of apiData.orgs) {
        counts.orgsSynced++;
        await q(
          `INSERT INTO company_org_snapshots(
            id,name,org_code,status,plan_type,owner_email,owner_name,active_students,seat_limit,
            active_staff,staff_limit,storage_used_bytes,storage_limit_bytes,ai_credits_used,
            ai_credits_limit,total_revenue_inr,trial_ends_at,created_at,synced_at
          ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET
            name=excluded.name,
            org_code=excluded.org_code,
            status=excluded.status,
            plan_type=excluded.plan_type,
            owner_email=excluded.owner_email,
            owner_name=excluded.owner_name,
            active_students=excluded.active_students,
            seat_limit=excluded.seat_limit,
            active_staff=excluded.active_staff,
            staff_limit=excluded.staff_limit,
            storage_used_bytes=excluded.storage_used_bytes,
            storage_limit_bytes=excluded.storage_limit_bytes,
            ai_credits_used=excluded.ai_credits_used,
            ai_credits_limit=excluded.ai_credits_limit,
            total_revenue_inr=excluded.total_revenue_inr,
            trial_ends_at=excluded.trial_ends_at,
            synced_at=excluded.synced_at`,
          o.id,
          str(o.name, 160),
          str(o.orgCode, 40),
          str(o.status, 30),
          str(o.planType, 40),
          str(o.owner?.email || o.ownerEmail || "", 160),
          str(o.owner?.fullName || o.ownerName || "", 160),
          Number(o.activeStudents || 0),
          Number(o.seatLimit || 0),
          Number(o.activeStaff || 0),
          Number(o.staffLimit || 0),
          String(o.storageUsedBytes || "0"),
          String(o.storageLimitBytes || "0"),
          Number(o.aiCreditsUsed || 0),
          Number(o.aiCreditsLimit || 0),
          Number(o.totalRevenueInr || 0),
          o.trialEndsAt ? new Date(o.trialEndsAt).toISOString() : "",
          o.createdAt ? new Date(o.createdAt).toISOString() : ts,
          ts,
        );
      }

      const affByUserId = new Map();
      for (const a of apiData.affiliates) {
        const code = str(a.referralCode || "", 60).toUpperCase();
        if (!code || code === "NOT_SET") continue;
        const [existing] = await q(
          "SELECT * FROM affiliates WHERE riskrule_user_id=? OR UPPER(code)=UPPER(?) LIMIT 1",
          a.id,
          code,
        );
        const bank = a.bankDetails ? JSON.stringify(a.bankDetails).slice(0, 180) : "";
        if (existing) {
          await q(
            "UPDATE affiliates SET partner_name=?, email=?, upi_or_bank=CASE WHEN ?<>'' THEN ? ELSE upi_or_bank END, source='riskrule.in', riskrule_user_id=? WHERE id=?",
            str(a.fullName || "Partner", 150),
            safeEmail(a.email || ""),
            bank,
            bank,
            a.id,
            existing.id,
          );
          affByUserId.set(a.id, existing.id);
        } else {
          const affId = randomUUID();
          await q(
            "INSERT INTO affiliates(id,code,partner_name,email,phone,commission_pct,upi_or_bank,status,created_at,source,riskrule_user_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
            affId,
            code,
            str(a.fullName || "Partner", 150),
            safeEmail(a.email || ""),
            "",
            20,
            bank,
            "Active",
            a.createdAt ? new Date(a.createdAt).toISOString() : ts,
            "riskrule.in",
            a.id,
          );
          affByUserId.set(a.id, affId);
        }
      }

      for (const p of apiData.payouts) {
        const crmAffId = affByUserId.get(p.affiliateId);
        if (!crmAffId) continue;
        const extId = `rr-payout:${p.id}`;
        const [existing] = await q("SELECT id, status FROM affiliate_payouts WHERE external_id=?", extId);
        const mappedStatus = p.status === "Paid" ? "Paid" : "Pending";
        const paidOn = p.createdAt ? new Date(p.createdAt).toISOString().slice(0, 10) : today();
        if (existing) {
          if (existing.status !== mappedStatus) {
            await q("UPDATE affiliate_payouts SET status=? WHERE id=?", mappedStatus, existing.id);
          }
        } else {
          const amountPaise = Math.max(100, Math.round(Number(p.amount || 0) * 100));
          await q(
            "INSERT INTO affiliate_payouts(id,affiliate_id,period,amount_paise,reference,status,paid_on,actor_id,created_at,external_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
            randomUUID(),
            crmAffId,
            paidOn.slice(0, 7),
            amountPaise,
            str(p.invoiceId || p.payoutMethod || p.id, 120),
            mappedStatus,
            paidOn,
            null,
            ts,
            extId,
          );
        }
      }
    });

    // Transaction 3: Sync payments, broker sync failure tickets, and final sync state
    await db.tx(async (q) => {
      for (const p of dbData.payments) {
        const mapped = userMap.get(p.user_id) || (await upsertCustomerAndLead(q, {
          id: p.user_id,
          email: p.email,
          fullName: p.full_name,
          phoneNumber: p.phone_number,
          plan: p.plan_type,
          referredByCode: p.referred_by_code,
        }));
        const inserted = await recordCompanyTransaction(q, {
          externalRef: p.razorpay_payment_id || `rr-pay:${p.id}`,
          source: "riskrule.in",
          kind: "b2c_payment",
          customerId: mapped.customerId,
          leadId: mapped.leadId,
          riskruleUserId: p.user_id,
          planCode: p.plan_type,
          billingCycle: p.billing_cycle,
          amountInr: Number(p.amount || 0) / 100,
          currency: p.currency || "INR",
          referralCode: p.referred_by_code || "",
          status: p.status || "captured",
          paidOn: p.created_at ? new Date(p.created_at).toISOString().slice(0, 10) : today(),
        });
        if (inserted) counts.paymentsSynced++;
      }

      for (const op of dbData.orgPayments) {
        const inserted = await recordCompanyTransaction(q, {
          externalRef: op.razorpay_payment_id || `rr-orgpay:${op.id}`,
          source: "riskrule.in",
          kind: op.payment_kind === "SEAT_TOPUP" ? "b2b_seat_topup" : "b2b_org_payment",
          riskruleUserId: op.paid_by_user_id || "",
          organizationId: op.organization_id,
          planCode: op.plan_type,
          billingCycle: op.billing_cycle,
          amountInr: Number(op.amount || 0) / 100,
          currency: op.currency || "INR",
          status: op.status || "captured",
          paidOn: op.created_at ? new Date(op.created_at).toISOString().slice(0, 10) : today(),
        });
        if (inserted) counts.paymentsSynced++;
      }

      for (const f of dbData.syncFailures) {
        const extEvent = `rr-notif:${f.id}`;
        const dup = await q("SELECT id FROM support_tickets WHERE external_event_id=?", extEvent);
        if (dup.length) continue;
        const brokerMatch = String(f.description || "").match(/from\s+([A-Z0-9_ -]+):/i);
        const broker = brokerMatch ? brokerMatch[1].trim() : "Broker";
        const created = await createSupportTicketRecord(
          q,
          {
            riskruleUserId: f.user_id,
            customerName: str(f.full_name || "RiskRule Trader", 120),
            customerEmail: safeEmail(f.email || ""),
            customerPhone: str(f.phone_number || "", 60),
            subject: `${broker} broker synchronization failure`,
            category: "Broker Synchronization",
            priority: "High",
            channel: "In-App Support",
            broker,
            description: str(f.description || "Broker synchronization failed.", 2000),
          },
          null,
        );
        await q("UPDATE support_tickets SET external_event_id=? WHERE id=?", extEvent, created.id);
        counts.ticketsCreated++;
      }

      await q(
        `INSERT INTO company_sync_state(
          id,last_sync_at,last_status,last_error,users_synced,orgs_synced,payments_synced,tickets_created,updated_at
        ) VALUES('default',?,'ok','',?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          last_sync_at=excluded.last_sync_at,
          last_status='ok',
          last_error='',
          users_synced=excluded.users_synced,
          orgs_synced=excluded.orgs_synced,
          payments_synced=excluded.payments_synced,
          tickets_created=excluded.tickets_created,
          updated_at=excluded.updated_at`,
        ts,
        counts.usersSynced,
        counts.orgsSynced,
        counts.paymentsSynced,
        counts.ticketsCreated,
        ts,
      );
    });

    return { ok: true, syncedAt: ts, ...counts };
  }

  return function syncCompany() {
    if (!running) {
      running = reconcile()
        .catch(async (err) => {
          const ts = now();
          await db
            .tx((q) =>
              q(
                `INSERT INTO company_sync_state(id,last_sync_at,last_status,last_error,updated_at)
                 VALUES('default',?,'error',?,?)
                 ON CONFLICT(id) DO UPDATE SET last_status='error',last_error=excluded.last_error,updated_at=excluded.updated_at`,
                ts,
                String(err.message || "Sync failed").slice(0, 300),
                ts,
              ),
            )
            .catch(() => {});
          throw err;
        })
        .finally(() => {
          running = null;
        });
    }
    return running;
  };
}
