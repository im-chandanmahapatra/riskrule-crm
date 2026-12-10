import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { randomBytes, createHash, scryptSync } from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";
import { openStore, migrations } from "./store.mjs";
import { act, state, bootstrap, verifyPassword, fail, now } from "./crm.mjs";
import {
  createSupportTicketRecord,
  verifySupportWebhook,
  ticketVisible,
  ticketCode,
  canEditTicket,
} from "./support.mjs";
import { listCustomers, getCustomer360, mergeCustomers } from "./customers.mjs";
import {
  listPersonalNotes,
  createPersonalNote,
  updatePersonalNote,
  listNoteRevisions,
  softDeletePersonalNote,
  restorePersonalNote,
  purgePersonalNote,
  listComplaints,
  createComplaint,
  updateComplaint,
  listNotifications,
  markNotificationRead,
} from "./notes.mjs";
import { bulkAssignLeads, getLeadAssignmentRules, saveLeadAssignmentRules } from "./hr.mjs";
import { getBootstrap, getDashboard, getPeoplePerformance } from "./bootstrap.mjs";
import { createCompanion } from "./lib/oreo/service.mjs";
import { processRiskRuleEvent } from "./riskrule-webhook.mjs";
import { createCompanyBridge, hasCompanyBridgeConfig } from "./riskrule-bridge.mjs";
import { createCompanySync, openReadOnlyCorePool, hasCompanyCoreDbConfig } from "./company-sync.mjs";
import { commsCapabilities, sendEmail } from "./lib/comms.mjs";
import { today } from "./validation.mjs";
import { createUploadStore } from "./lib/uploads.mjs";
import { createEventBus } from "./lib/events.mjs";
import { createPortal } from "./portal.mjs";
import { createSync } from "./sync.mjs";
import {
  whatsAppSettings,
  verifySubscription,
  verifyDelivery,
  receiveMessages,
} from "./whatsapp.mjs";
import {
  securityHeaders,
  requestId,
  sendBytes,
  sendJson,
  compressBundle,
  createStaticServer,
  rawBody,
  parseBody,
} from "./lib/http.mjs";
import { createAppCache } from "./lib/cache.mjs";
import {
  createRateLimiter,
  enforceRateLimit,
  hitPersistentRateLimit,
  resetPersistentRateLimit,
} from "./lib/rate-limit.mjs";
import { verifyTotp, hashRecoveryCode } from "./lib/totp.mjs";
import { createLogger, silentLogger } from "./lib/logger.mjs";

const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);
const digest = (v) => createHash("sha256").update(v).digest("hex");
/* Verified against when an email is unknown, so response time does not reveal which accounts exist.
   Built on first use rather than at import, which keeps serverless cold starts short. */
let decoy = "";
const decoyHash = () => {
  if (!decoy) {
    const salt = randomBytes(16).toString("hex");
    decoy = salt + ":" + scryptSync(randomBytes(16), salt, 64).toString("hex");
  }
  return decoy;
};
const rawPublicDir = fileURLToPath(new URL("./public/", import.meta.url));
const builtPublicDir = fileURLToPath(new URL("./dist/public/", import.meta.url));
const builtIndexFile = fileURLToPath(new URL("./dist/public/index.html", import.meta.url));
const SESSION_SECONDS = 12 * 3600;

export async function makeServer({ location, env = {}, logger = silentLogger }) {
  const serveRawPublic =
    env.CRM_SERVE_RAW_PUBLIC === "1" || process.argv.includes("--raw-public");
  const publicDir =
    !serveRawPublic && existsSync(builtIndexFile)
      ? builtPublicDir
      : rawPublicDir;
  const db = await openStore(location, env);
  const uploads = createUploadStore(location, env);
  const events = createEventBus();
  const messaging = whatsAppSettings(env);
  const portal = createPortal(env);
  const sync = createSync(db, portal);
  const companyBridge = hasCompanyBridgeConfig(env) ? createCompanyBridge(env) : null;
  const coreDbPool = hasCompanyCoreDbConfig(env) ? await openReadOnlyCorePool(env) : null;
  const companySync = createCompanySync({ db, bridge: companyBridge, env, readOnlyPool: coreDbPool });
  const serveStatic = createStaticServer(publicDir);
  const started = Date.now();
  const secure = env.CRM_PUBLIC_ORIGIN?.startsWith("https://") === true;
  const trustProxy = env.CRM_TRUST_PROXY === "1";
  // Failed sign-ins are throttled per network address and, separately, per account.
  const byAddress = createRateLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });
  const byAccount = createRateLimiter({ limit: 8, windowMs: 10 * 60 * 1000 });
  const globalApiIp = createRateLimiter({ limit: 300, windowMs: 60 * 1000 });
  const webhookIp = createRateLimiter({ limit: 120, windowMs: 60 * 1000 });
  const mutationRate = createRateLimiter({ limit: 120, windowMs: 60 * 1000 });
  const aiRate = createRateLimiter({ limit: 20, windowMs: 60 * 1000 });
  const companyBridgeRate = createRateLimiter({ limit: 40, windowMs: 60 * 1000 });
  const uploadRate = createRateLimiter({ limit: 20, windowMs: 60 * 1000 });
  let syncError = "";
  /* Several processes share one database on serverless hosts (Vercel) or when CRM_MULTI_INSTANCE=1.
     A process-local counter cannot see changes made by the others, so there the snapshot tag is a
     hash of the snapshot itself: still a cheap 304 for the browser, and always correct. */
  const multiInstance = env.VERCEL === "1" || env.CRM_MULTI_INSTANCE === "1";
  const cache = createAppCache({ enabled: !multiInstance });
  /* Bumped after every committed change. It lets GET /api/state answer "unchanged" without building
     the snapshot when one server process owns the database. */
  let revision = 0;
  const bump = () => {
    revision++;
    cache.invalidateData();
    if (!multiInstance) events.broadcast("update", { revision });
  };
  const getStaffDirectory = (q) =>
    cache.getReference("staff:dir", async () =>
      (await q("SELECT id,name,role,team,grants,active FROM staff")).map((u) => ({
        ...u,
        active: Boolean(u.active),
        grants: JSON.parse(u.grants || "[]"),
      })),
    );
  const runSync = async () => {
    try {
      const result = await sync();
      syncError = "";
      bump();
      return result;
    } catch (e) {
      syncError =
        "Portal reconciliation requires attention. Check mappings and credentials.";
      logger.error("portal sync failed", { code: e.code || e.name });
      throw e;
    }
  };
  const timer = portal
    ? setInterval(() => runSync().catch(() => { }), 60000).unref()
    : null;
  const companySyncInterval = Number(env.RISKRULE_SYNC_INTERVAL_MS || 120000);
  const companyTimer =
    !multiInstance && (companyBridge?.isConfigured() || coreDbPool) && companySyncInterval >= 15000
      ? setInterval(() => companySync().then(() => bump()).catch(() => { }), companySyncInterval).unref()
      : null;

  const sessionCookie = "crm_session";
  const sessionPattern = new RegExp(
    "(?:^|;\\s*)" + sessionCookie + "=([a-f0-9]{64})(?:;|$)",
  );
  const cookie = (token, age) =>
    sessionCookie +
    "=" +
    token +
    "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
    age +
    (secure ? "; Secure" : "");
  const stateTagFor = (userId) =>
    multiInstance
      ? true
      : `"${revision}.${today()}.${Math.floor(Date.now() / 3600000)}.${syncError ? 1 : 0}.${userId}"`;
  async function signIn(q, userId, req = null) {
    const token = randomBytes(32).toString("hex");
    const ts = now();
    const ops = [
      q(
        "INSERT INTO sessions(token,user_id,expires,created_at,last_seen_at,user_agent,ip_address) VALUES(?,?,?,?,?,?,?)",
        digest(token),
        userId,
        new Date(Date.now() + SESSION_SECONDS * 1000).toISOString(),
        ts,
        ts,
        req ? String(req.headers["user-agent"] || "").slice(0, 180) : "",
        req ? clientAddress(req).slice(0, 64) : "",
      ),
    ];
    if (Math.random() < 0.1) ops.push(q("DELETE FROM sessions WHERE expires<=?", ts));
    await Promise.all(ops);
    return token;
  }
  /* The address that rate limits apply to. Forwarded headers are only believed behind a trusted proxy. */
  function clientAddress(req) {
    if (trustProxy) {
      const forwarded = String(req.headers["x-forwarded-for"] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (forwarded.length) return forwarded.at(-1);
    }
    return req.socket.remoteAddress || "unknown";
  }

  const server = http.createServer(async (req, res) => {
    const id = requestId();
    const began = process.hrtime.bigint();
    res.setHeader("X-Request-Id", id);
    securityHeaders(res, { secure });
    res.on("finish", () => {
      const path = new URL(req.url, "http://localhost").pathname;
      if (path === "/api/health") return;
      logger.info("request", {
        id,
        method: req.method,
        path,
        status: res.statusCode,
        ms: Math.round(Number(process.hrtime.bigint() - began) / 1e5) / 10,
      });
    });
    const send = (code, obj, options) => sendJson(req, res, code, obj, options);
    try {
      const host = req.headers.host || "";
      const localHost = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host);
      if (
        !localHost &&
        (!env.CRM_PUBLIC_ORIGIN || new URL(env.CRM_PUBLIC_ORIGIN).host !== host)
      )
        fail("Unrecognized host.", 403);
      const url = new URL(req.url, "http://localhost");
      const path = url.pathname;
      const reqIp = clientAddress(req);
      if (path !== "/api/health" && (path.startsWith("/api/") || path.startsWith("/webhooks/"))) {
        enforceRateLimit(globalApiIp, "g:" + reqIp, res, "Rate limit exceeded. Slow down and retry shortly.");
      }
      if (path === "/webhooks/whatsapp" && messaging) {
        enforceRateLimit(webhookIp, "wh:" + reqIp, res, "Webhook rate limit exceeded.");
        if (req.method === "GET") {
          const challenge = verifySubscription(url, messaging);
          res.writeHead(200, { "Content-Type": "text/plain" });
          return res.end(challenge);
        }
        if (req.method !== "POST") fail("Method unavailable.", 405);
        const bytes = await rawBody(req);
        verifyDelivery(bytes, req.headers["x-hub-signature-256"], messaging);
        const payload = parseBody(bytes);
        await db.tx((q) => receiveMessages(q, payload, messaging));
        bump();
        return send(200, { ok: true });
      }
      if (path === "/webhooks/support") {
        enforceRateLimit(webhookIp, "wh:" + reqIp, res, "Webhook rate limit exceeded.");
        if (req.method !== "POST") fail("Method unavailable.", 405);
        const bytes = await rawBody(req);
        verifySupportWebhook(
          bytes,
          req.headers["x-riskrule-signature"],
          env.RISKRULE_WEBHOOK_SECRET || "",
        );
        const payload = parseBody(bytes);
        const eventId = String(req.headers["x-riskrule-event-id"] || "").trim().slice(0, 160);
        const deliveryId = randomBytes(16).toString("hex");
        try {
          const outcome = await db.tx(async (q) => {
            if (eventId) {
              const dup = await q("SELECT id FROM webhook_events WHERE id=?", "support:" + eventId);
              if (dup.length) return { duplicate: true };
            }
            const created = await createSupportTicketRecord(q, payload, null);
            const ts = now();
            if (eventId) {
              await q(
                "INSERT INTO webhook_events(id,source,event_type,status,received_at) VALUES(?,?,?,?,?)",
                "support:" + eventId,
                "support",
                "ticket.created",
                "processed",
                ts,
              );
            }
            await q(
              "INSERT INTO webhook_deliveries(id,source,event_type,payload,status,http_status,error_message,retry_count,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
              deliveryId,
              "support",
              "ticket.created",
              bytes.toString("utf8").slice(0, 8000),
              "processed",
              201,
              "",
              0,
              ts,
              ts,
            );
            return created;
          });
          if (outcome.duplicate) return send(200, { ok: true, duplicate: true });
          bump();
          return send(201, { ok: true, ...outcome });
        } catch (err) {
          const ts = now();
          await db.tx((q) =>
            q(
              "INSERT INTO webhook_deliveries(id,source,event_type,payload,status,http_status,error_message,retry_count,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
              deliveryId,
              "support",
              "ticket.created",
              bytes.toString("utf8").slice(0, 8000),
              "failed",
              err.status || 500,
              String(err.message || "Webhook failed").slice(0, 400),
              0,
              ts,
              ts,
            ),
          ).catch(() => { });
          throw err;
        }
      }
      if (path === "/webhooks/riskrule") {
        enforceRateLimit(webhookIp, "wh:" + reqIp, res, "Webhook rate limit exceeded.");
        if (req.method !== "POST") fail("Method unavailable.", 405);
        const bytes = await rawBody(req);
        verifySupportWebhook(
          bytes,
          req.headers["x-riskrule-signature"],
          env.RISKRULE_WEBHOOK_SECRET || "",
        );
        const payload = parseBody(bytes);
        const eventId = String(req.headers["x-riskrule-event-id"] || "").trim().slice(0, 160);
        const eventType = String(payload.event || "unknown").slice(0, 80);
        const deliveryId = randomBytes(16).toString("hex");
        try {
          const outcome = await db.tx(async (q) => {
            if (eventId) {
              const dup = await q("SELECT id FROM webhook_events WHERE id=?", "riskrule:" + eventId);
              if (dup.length) return { duplicate: true };
            }
            const resObj = await processRiskRuleEvent(q, payload);
            const ts = now();
            if (eventId) {
              await q(
                "INSERT INTO webhook_events(id,source,event_type,status,received_at) VALUES(?,?,?,?,?)",
                "riskrule:" + eventId,
                "riskrule",
                eventType,
                "processed",
                ts,
              );
            }
            await q(
              "INSERT INTO webhook_deliveries(id,source,event_type,payload,status,http_status,error_message,retry_count,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
              deliveryId,
              "riskrule",
              eventType,
              bytes.toString("utf8").slice(0, 8000),
              "processed",
              200,
              "",
              0,
              ts,
              ts,
            );
            return resObj;
          });
          if (outcome.duplicate) return send(200, { ok: true, duplicate: true });
          bump();
          return send(200, { ok: true, ...outcome });
        } catch (err) {
          const ts = now();
          await db.tx((q) =>
            q(
              "INSERT INTO webhook_deliveries(id,source,event_type,payload,status,http_status,error_message,retry_count,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
              deliveryId,
              "riskrule",
              eventType,
              bytes.toString("utf8").slice(0, 8000),
              "failed",
              err.status || 500,
              String(err.message || "Webhook failed").slice(0, 400),
              0,
              ts,
              ts,
            ),
          ).catch(() => { });
          throw err;
        }
      }
      if (req.method === "GET" && path === "/api/health") {
        try {
          await db.ping();
          return send(200, {
            status: "ok",
            version,
            uptimeSeconds: Math.round((Date.now() - started) / 1000),
            migrations: migrations.length,
          });
        } catch (e) {
          logger.error("health check failed", { code: e.code || e.name });
          return send(503, { status: "unavailable" });
        }
      }
      if ((req.method === "GET" || req.method === "HEAD") && !path.startsWith("/api/"))
        return await serveStatic(req, res, path);
      if (!path.startsWith("/api/")) fail("Page unavailable.", 404);
      const token = (req.headers.cookie || "").match(sessionPattern)?.[1] || "";
      const tokenDigest = token ? digest(token) : "";
      async function identify(q) {
        if (!tokenDigest) fail("Please sign in.", 401);
        const cached = cache.getSession(tokenDigest);
        if (cached) {
          await q.setActor?.(cached);
          return cached;
        }
        const [s] = await q(
          "SELECT staff.id,staff.role FROM sessions JOIN staff ON sessions.user_id=staff.id WHERE token=? AND expires>? AND staff.active=1",
          tokenDigest,
          now(),
        );
        if (!s) fail("Please sign in.", 401);
        cache.setSession(tokenDigest, s);
        await q.setActor?.(s);
        return s;
      }
      const oreo = createCompanion({ db, env, identify });
      if (path.startsWith('/api/oreo/')) {
        if (env.OREO_ENABLED === '0' || ((env.VERCEL || env.NODE_ENV === 'production') && env.OREO_ENABLED !== '1')) fail('Companion is disabled.', 404);
        if (!token) fail("Please sign in.", 401);
        await db.tx(identify, { readOnly: true });
        await oreo.checkDatabase();
        if (req.method === 'GET' && path === '/api/oreo/preferences') return send(200, { ...await oreo.preferences(), capabilities: { three: env.OREO_3D_ENABLED !== '0', voice: false } });
        if (req.method === 'GET' && path === '/api/oreo/history') return send(200, await oreo.history());
      }
      if (req.method === "GET" && path === "/api/setup")
        return send(200, {
          required: await cache.getReference("setup:required", () =>
            db.tx(
              async (q) => !(await q("SELECT id FROM staff LIMIT 1")).length,
              { readOnly: true },
            ),
          ),
        });
      if (req.method === "GET" && path === "/api/events") {
        if (!token) fail("Please sign in.", 401);
        const user = await db.tx(identify, { readOnly: true });
        if (multiInstance) return send(200, { mode: "polling" });
        events.subscribe(res, user.id);
        return;
      }
      if (req.method === "GET" && path.startsWith("/api/attachments/")) {
        const attId = decodeURIComponent(path.slice("/api/attachments/".length));
        const meta = await db.tx(async (q) => {
          const user = await identify(q);
          const [att] = await q("SELECT * FROM attachments WHERE id=?", attId);
          if (!att) fail("Attachment unavailable.", 404);
          if (att.ownerKind === "ticket") {
            const staffRows = await getStaffDirectory(q);
            const me = staffRows.find((u) => u.id === user.id);
            const [t] = await q("SELECT * FROM support_tickets WHERE id=?", att.ownerId);
            if (!t || !ticketVisible(me, t, staffRows)) fail("Attachment forbidden.", 403);
          } else if (att.ownerKind === "message") {
            const [m] = await q(
              "SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id=?",
              att.ownerId,
              user.id,
            );
            if (!m) fail("Attachment forbidden.", 403);
          } else if (att.ownerKind === "request") {
            const [r] = await q("SELECT employee_id FROM employee_requests WHERE id=?", att.ownerId);
            if (!r || (r.employeeId !== user.id && !["Owner", "HR"].includes(user.role)))
              fail("Attachment forbidden.", 403);
          } else if (att.ownerKind === "document") {
            if (!["Owner", "HR"].includes(user.role)) {
              const [doc] = await q(
                "SELECT employee_id FROM employee_documents WHERE attachment_id=?",
                att.id,
              ).catch(() => []);
              if (!doc || (doc.employeeId && doc.employeeId !== user.id))
                fail("Attachment forbidden.", 403);
            }
          }
          return att;
        }, { readOnly: true });
        const bytes = await uploads.read(meta.storageKey, meta.storageProvider);
        res.writeHead(200, {
          "Content-Type": meta.mimeType,
          "Content-Length": bytes.length,
          "Content-Disposition": `attachment; filename="${meta.filename.replace(/"/g, "")}"`,
          "Cache-Control": "private, no-store",
        });
        return res.end(bytes);
      }
      if (req.method === "GET" && path === "/api/leads") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const staffRows = await getStaffDirectory(q);
          const me = staffRows.find((u) => u.id === user.id) || user;
          const page = Math.max(1, Number(url.searchParams.get("page") || 1));
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25)));
          const qStr = String(url.searchParams.get("q") || "").trim().toLowerCase();
          const stageFilter = String(url.searchParams.get("stage") || "").trim();
          const canAssignLeads =
            ["Owner", "Manager"].includes(me.role) ||
            (me.role === "HR" && (me.grants || []).includes("assign"));
          const whereParts = ["archived_at=''"];
          const params = [];
          if (me.role !== "Owner") {
            const scopeOr = ["assignee_id=?"];
            params.push(me.id);
            if (canAssignLeads) scopeOr.push("(assignee_id IS NULL AND private=0)");
            if (me.role === "Manager") {
              scopeOr.push("assignee_id IN (SELECT id FROM staff WHERE team=?)");
              params.push(me.team);
            }
            whereParts.push("(" + scopeOr.join(" OR ") + ")");
          }
          if (stageFilter) {
            whereParts.push("stage=?");
            params.push(stageFilter);
          }
          if (qStr) {
            const like = `%${qStr}%`;
            whereParts.push(
              "(LOWER(COALESCE(name,'')) LIKE ? OR LOWER(COALESCE(email,'')) LIKE ? OR LOWER(COALESCE(phone,'')) LIKE ? OR LOWER(COALESCE(customer_code,'')) LIKE ? OR LOWER(COALESCE(source,'')) LIKE ?)",
            );
            params.push(like, like, like, like, like);
          }
          const whereSql = " WHERE " + whereParts.join(" AND ");
          const offset = (page - 1) * limit;
          const [[cntRow], rows] = await Promise.all([
            q("SELECT COUNT(*) AS cnt FROM leads" + whereSql, ...params),
            q(
              "SELECT * FROM leads" + whereSql + " ORDER BY created_at DESC LIMIT ? OFFSET ?",
              ...params,
              limit,
              offset,
            ),
          ]);
          const total = Number(cntRow?.cnt || 0);
          return {
            items: rows.map((l) => ({ ...l, private: Boolean(l.private) })),
            total,
            page,
            limit,
            pages: Math.max(1, Math.ceil(total / limit)),
          };
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/tickets") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const staffRows = await getStaffDirectory(q);
          const userById = new Map(staffRows.map((u) => [u.id, u]));
          const me = userById.get(user.id) || user;
          const page = Math.max(1, Number(url.searchParams.get("page") || 1));
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25)));
          const statusFilter = String(url.searchParams.get("status") || "").trim();
          const priorityFilter = String(url.searchParams.get("priority") || "").trim();
          const qStr = String(url.searchParams.get("q") || "").trim().toLowerCase();
          const whereParts = [];
          const params = [];
          if (me.role !== "Owner" && me.role !== "HR") {
            whereParts.push(
              "(assignee_id=? OR created_by=? OR escalated_to=? OR assignee_id IS NULL OR assignee_id IN (SELECT id FROM staff WHERE team=?))",
            );
            params.push(me.id, me.id, me.id, me.team);
          }
          if (statusFilter) {
            whereParts.push("status=?");
            params.push(statusFilter);
          }
          if (priorityFilter) {
            whereParts.push("priority=?");
            params.push(priorityFilter);
          }
          if (qStr) {
            const like = `%${qStr}%`;
            const numMatch = qStr.match(/^#?(\d+)$/);
            const rrMatch = qStr.match(/^rr-t-0*(\d+)$/);
            const num = numMatch ? Number(numMatch[1]) : rrMatch ? Number(rrMatch[1]) : null;
            if (num !== null && Number.isFinite(num)) {
              whereParts.push(
                "(ticket_number=? OR LOWER(COALESCE(customer_name,'')) LIKE ? OR LOWER(COALESCE(customer_email,'')) LIKE ? OR LOWER(COALESCE(subject,'')) LIKE ? OR LOWER(COALESCE(category,'')) LIKE ? OR LOWER(COALESCE(broker,'')) LIKE ?)",
              );
              params.push(num, like, like, like, like, like);
            } else {
              whereParts.push(
                "(LOWER(COALESCE(customer_name,'')) LIKE ? OR LOWER(COALESCE(customer_email,'')) LIKE ? OR LOWER(COALESCE(subject,'')) LIKE ? OR LOWER(COALESCE(category,'')) LIKE ? OR LOWER(COALESCE(broker,'')) LIKE ?)",
              );
              params.push(like, like, like, like, like);
            }
          }
          const whereSql = whereParts.length ? " WHERE " + whereParts.join(" AND ") : "";
          const orderSql =
            " ORDER BY CASE status WHEN 'Open' THEN 0 WHEN 'Assigned' THEN 1 WHEN 'Escalated' THEN 2 WHEN 'In Progress' THEN 3 WHEN 'Waiting on Customer' THEN 4 WHEN 'Resolved' THEN 5 ELSE 6 END, CASE priority WHEN 'Urgent' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END, updated_at DESC";
          const offset = (page - 1) * limit;
          const [[cntRow], rows] = await Promise.all([
            q("SELECT COUNT(*) AS cnt FROM support_tickets" + whereSql, ...params),
            q(
              "SELECT * FROM support_tickets" + whereSql + orderSql + " LIMIT ? OFFSET ?",
              ...params,
              limit,
              offset,
            ),
          ]);
          const total = Number(cntRow?.cnt || 0);
          const nowMs = Date.now();
          const items = rows.map((t) => {
            const active = !["Resolved", "Closed"].includes(t.status);
            const dueMs = Date.parse(t.slaDueAt);
            const slaState = !active
              ? t.resolvedAt && Date.parse(t.resolvedAt) <= dueMs
                ? "Met"
                : "Completed"
              : nowMs > dueMs
                ? "Breached"
                : dueMs - nowMs <= 60 * 60 * 1000
                  ? "At risk"
                  : "On track";
            return {
              ...t,
              code: ticketCode(t.ticketNumber),
              assigneeName: userById.get(t.assigneeId)?.name || "Unassigned",
              escalatedToName: userById.get(t.escalatedTo)?.name || "",
              createdByName: userById.get(t.createdBy)?.name || "Customer Portal",
              canEdit: canEditTicket(me, t, staffRows),
              slaState,
            };
          });
          return {
            items,
            total,
            page,
            limit,
            pages: Math.max(1, Math.ceil(total / limit)),
          };
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/audit") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          if (user.role !== "Owner") fail("You do not have permission for this action.", 403);
          const page = Math.max(1, Number(url.searchParams.get("page") || 1));
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 50)));
          const qStr = String(url.searchParams.get("q") || "").trim().toLowerCase();
          const offset = (page - 1) * limit;
          if (!qStr) {
            const [[cntRow], rows] = await Promise.all([
              q("SELECT COUNT(*) AS cnt FROM audit"),
              q("SELECT * FROM audit ORDER BY at DESC LIMIT ? OFFSET ?", limit, offset),
            ]);
            const total = Number(cntRow?.cnt || 0);
            return {
              items: rows.map((a) => ({ ...a, from: a.previous, to: a.recipient })),
              total,
              page,
              limit,
              pages: Math.max(1, Math.ceil(total / limit)),
            };
          }
          const like = `%${qStr}%`;
          const [[cntRow], rows] = await Promise.all([
            q(
              "SELECT COUNT(*) AS cnt FROM audit WHERE LOWER(action) LIKE ? OR LOWER(subject) LIKE ? OR LOWER(actor) LIKE ? OR LOWER(previous) LIKE ? OR LOWER(recipient) LIKE ?",
              like, like, like, like, like,
            ),
            q(
              "SELECT * FROM audit WHERE LOWER(action) LIKE ? OR LOWER(subject) LIKE ? OR LOWER(actor) LIKE ? OR LOWER(previous) LIKE ? OR LOWER(recipient) LIKE ? ORDER BY at DESC LIMIT ? OFFSET ?",
              like, like, like, like, like, limit, offset,
            ),
          ]);
          const total = Number(cntRow?.cnt || 0);
          return {
            items: rows.map((a) => ({ ...a, from: a.previous, to: a.recipient })),
            total,
            page,
            limit,
            pages: Math.max(1, Math.ceil(total / limit)),
          };
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/state") {
        if (!token) fail("Please sign in.", 401);
        const cachedUser = cache.getSession(tokenDigest);
        if (cachedUser) {
          const fastTag = stateTagFor(cachedUser.id);
          if (fastTag !== true && req.headers["if-none-match"] === fastTag) {
            res.writeHead(304, { ETag: fastTag, "Cache-Control": "no-store" });
            return res.end();
          }
          if (fastTag !== true) {
            const snap = cache.getSnapshot(fastTag);
            if (snap) {
              res.setHeader(
                "Server-Timing",
                "app;dur=" + Math.round(Number(process.hrtime.bigint() - began) / 1e5) / 10,
              );
              return sendBytes(
                req,
                res,
                200,
                snap.raw,
                { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
                { compress: true, etag: fastTag, precompressed: snap },
              );
            }
          }
        }
        // Identify and build the snapshot in one transaction: one connection checkout, fewer round trips.
        const snapshot = await db.tx(
          async (q) => {
            const user = await identify(q);
            // Time-based parts of the snapshot (due today, 24-hour assignment notices) are covered by the date and hour.
            const tag = stateTagFor(user.id);
            if (tag !== true && req.headers["if-none-match"] === tag) return { tag };
            if (tag !== true) {
              const snap = cache.getSnapshot(tag);
              if (snap) return { tag, snap };
            }
            return { tag, result: await state(q, user.id, tokenDigest, { cache }) };
          },
          { readOnly: true, actor: cachedUser || null },
        );
        if (!snapshot.result && !snapshot.snap) {
          res.writeHead(304, { ETag: snapshot.tag, "Cache-Control": "no-store" });
          return res.end();
        }
        res.setHeader(
          "Server-Timing",
          "app;dur=" + Math.round(Number(process.hrtime.bigint() - began) / 1e5) / 10,
        );
        if (snapshot.snap) {
          return sendBytes(
            req,
            res,
            200,
            snapshot.snap.raw,
            { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
            { compress: true, etag: snapshot.tag, precompressed: snapshot.snap },
          );
        }
        const { result } = snapshot;
        if (syncError && result.me.role === "Owner")
          result.notifications.unshift({
            message: syncError,
            kind: "page",
            page: "Plans & Tiers",
          });
        const payload = { ...result, portalEnabled: Boolean(portal), capabilities: commsCapabilities(env) };
        if (snapshot.tag !== true) {
          const bundle = compressBundle(Buffer.from(JSON.stringify(payload)));
          cache.setSnapshot(snapshot.tag, bundle);
          return sendBytes(
            req,
            res,
            200,
            bundle.raw,
            { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
            { compress: true, etag: snapshot.tag, precompressed: bundle },
          );
        }
        return send(200, payload, { etag: snapshot.tag });
      }
      if (req.method === "GET" && path === "/api/bootstrap") {
        if (!token) fail("Please sign in.", 401);
        const cachedUser = cache.getSession(tokenDigest);
        const bootKey = cachedUser ? `boot:${cachedUser.id}:${revision}:${today()}` : "";
        const cachedBoot = bootKey ? cache.dashboards.get(bootKey) : undefined;
        if (cachedBoot) return send(200, cachedBoot);
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          return cache.getDashboard(`boot:${user.id}:${revision}:${today()}`, () =>
            getBootstrap(q, user.id),
          );
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/dashboard") {
        if (!token) fail("Please sign in.", 401);
        const cachedUser = cache.getSession(tokenDigest);
        const dashKey = cachedUser ? `dash:${cachedUser.id}:${revision}:${today()}` : "";
        const cachedDash = dashKey ? cache.dashboards.get(dashKey) : undefined;
        if (cachedDash) return send(200, cachedDash);
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          return cache.getDashboard(`dash:${user.id}:${revision}:${today()}`, () =>
            getDashboard(q, user.id),
          );
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/customers") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const users = await getStaffDirectory(q);
          const me = users.find((u) => u.id === user.id);
          const page = Math.max(1, Number(url.searchParams.get("page") || 1));
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25)));
          const query = String(url.searchParams.get("q") || "");
          return listCustomers(q, me, users, { query, page, limit });
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && /^\/api\/customers\/[^/]+\/360$/.test(path)) {
        const custKey = decodeURIComponent(path.split("/")[3]);
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const users = await getStaffDirectory(q);
          const me = users.find((u) => u.id === user.id);
          return getCustomer360(q, me, users, custKey);
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/personal-notes") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const includeDeleted = url.searchParams.get("deleted") === "1";
          const query = String(url.searchParams.get("q") || "");
          return listPersonalNotes(q, user, { includeDeleted, query });
        }, { readOnly: true });
        return send(200, { items: result });
      }
      if (req.method === "GET" && /^\/api\/personal-notes\/[^/]+\/revisions$/.test(path)) {
        const noteId = decodeURIComponent(path.split("/")[3]);
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          return listNoteRevisions(q, user, noteId);
        }, { readOnly: true });
        return send(200, { items: result });
      }
      if (req.method === "GET" && path === "/api/complaints") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          return listComplaints(q, user);
        }, { readOnly: true });
        return send(200, { items: result });
      }
      if (req.method === "GET" && path === "/api/notifications") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const unreadOnly = url.searchParams.get("unread") === "1";
          const limit = Number(url.searchParams.get("limit") || 40);
          return listNotifications(q, user, { unreadOnly, limit });
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/hr/lead-assignment-rules") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          if (!["Owner", "HR"].includes(user.role))
            fail("You do not have permission to view assignment rules.", 403);
          return getLeadAssignmentRules(q);
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && /^\/api\/people\/[^/]+\/performance$/.test(path)) {
        const targetId = decodeURIComponent(path.split("/")[3]);
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const [me] = await q("SELECT id,name,role,team FROM staff WHERE id=?", user.id);
          return getPeoplePerformance(q, me, targetId, {
            from: String(url.searchParams.get("from") || ""),
            to: String(url.searchParams.get("to") || ""),
          });
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/messages") {
        const convId = String(url.searchParams.get("conversationId") || "").trim();
        if (!convId) fail("conversationId is required.");
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const [member] = await q(
            "SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id=?",
            convId,
            user.id,
          );
          if (!member) fail("You do not have access to this conversation.", 403);
          const before = String(url.searchParams.get("before") || "");
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 40)));
          const items = before
            ? await q(
              "SELECT * FROM team_messages WHERE conversation_id=? AND created_at<? ORDER BY created_at DESC LIMIT ?",
              convId,
              before,
              limit,
            )
            : await q(
              "SELECT * FROM team_messages WHERE conversation_id=? ORDER BY created_at DESC LIMIT ?",
              convId,
              limit,
            );
          return { items: items.reverse(), hasMore: items.length === limit };
        }, { readOnly: true });
        return send(200, result);
      }
      const requireBridge = () => {
        if (!companyBridge?.isConfigured()) {
          fail("RiskRule company bridge is not configured.", 503);
        }
        return companyBridge;
      };
      if (req.method === "GET" && path.startsWith("/api/company/")) {
        enforceRateLimit(companyBridgeRate, "comp:" + reqIp, res, "Too many Company Platform requests. Please wait a minute.");
        const requireOwner = async () =>
          db.tx(async (q) => {
            const user = await identify(q);
            if (user.role !== "Owner") fail("You do not have permission for this action.", 403);
            const [me] = await q("SELECT id,name,role FROM staff WHERE id=?", user.id);
            const [syncState] = await q("SELECT * FROM company_sync_state WHERE id='default' LIMIT 1");
            return { me, syncState: syncState || null };
          }, { readOnly: true });
        const { syncState } = await requireOwner();
        const configured = Boolean(companyBridge?.isConfigured());
        if (path === "/api/company/overview") {
          if (!configured) {
            const snapshots = await db.tx(async (q) => {
              const [[uCnt], [oCnt], [txCnt]] = await Promise.all([
                q("SELECT COUNT(*) AS cnt FROM company_user_snapshots"),
                q("SELECT COUNT(*) AS cnt FROM company_org_snapshots"),
                q("SELECT COUNT(*) AS cnt FROM company_transactions"),
              ]);
              return { users: Number(uCnt?.cnt || 0), orgs: Number(oCnt?.cnt || 0), txs: Number(txCnt?.cnt || 0) };
            }, { readOnly: true });
            return send(200, { configured: false, coreDbConfigured: Boolean(coreDbPool), syncState, snapshots });
          }
          const [bridgeHealth, stats, revenue, activity] = await Promise.all([
            companyBridge.health(),
            companyBridge.getStats().catch(() => null),
            companyBridge.getRevenueSummary().catch(() => null),
            companyBridge.getStatsActivity().catch(() => ({ activity: [] })),
          ]);
          return send(200, {
            configured: true,
            coreDbConfigured: Boolean(coreDbPool),
            bridgeHealth,
            syncState,
            stats,
            revenue,
            activity: activity?.activity || [],
          });
        }
        if (path === "/api/company/users") {
          const params = Object.fromEntries(url.searchParams.entries());
          if (!configured) {
            const rows = await db.tx((q) => q("SELECT * FROM company_user_snapshots ORDER BY created_at DESC LIMIT 100"), { readOnly: true });
            return send(200, { users: rows, total: rows.length, page: 1, limit: 100, cached: true });
          }
          return send(200, await companyBridge.listUsers(params));
        }
        if (/^\/api\/company\/users\/[^/]+$/.test(path)) {
          const userId = decodeURIComponent(path.split("/")[4]);
          return send(200, await requireBridge().getUserDetail(userId));
        }
        if (path === "/api/company/organizations") {
          const params = Object.fromEntries(url.searchParams.entries());
          if (!configured) {
            const rows = await db.tx((q) => q("SELECT * FROM company_org_snapshots ORDER BY created_at DESC LIMIT 100"), { readOnly: true });
            return send(200, { organizations: rows, total: rows.length, page: 1, pageSize: 100, cached: true });
          }
          return send(200, await companyBridge.listOrganizations(params));
        }
        if (/^\/api\/company\/organizations\/[^/]+$/.test(path)) {
          const orgId = decodeURIComponent(path.split("/")[4]);
          return send(200, await requireBridge().getOrganizationDetail(orgId));
        }
        if (path === "/api/company/affiliates") {
          const bridge = requireBridge();
          const params = Object.fromEntries(url.searchParams.entries());
          const [stats, list, payouts, referrals] = await Promise.all([
            bridge.getAffiliateStats(),
            bridge.listAffiliates(params),
            bridge.listAffiliatePayouts({ page: 1, limit: 25, status: params.status || "ALL" }),
            bridge.listAffiliateReferrals({ page: 1, limit: 25 }),
          ]);
          return send(200, {
            stats,
            affiliates: list?.affiliates || [],
            payouts: payouts?.payouts || [],
            referrals: referrals?.referrals || [],
          });
        }
        if (path === "/api/company/brokers") {
          return send(200, await requireBridge().listBrokers());
        }
        if (path === "/api/company/trades") {
          return send(200, await requireBridge().listTradesByUser(Object.fromEntries(url.searchParams.entries())));
        }
        if (path === "/api/company/ai-insights") {
          return send(200, await requireBridge().listAiInsights(Object.fromEntries(url.searchParams.entries())));
        }
        if (path === "/api/company/audit-logs") {
          return send(200, await requireBridge().listAuditLogs(Object.fromEntries(url.searchParams.entries())));
        }
        if (path === "/api/company/settings") {
          const bridge = requireBridge();
          const [settings, rules, strategies] = await Promise.all([
            bridge.getSettings(),
            bridge.listPlatformRules(),
            bridge.listStrategies({ page: 1, limit: 50 }),
          ]);
          return send(200, {
            settings: settings?.settings || [],
            platformRules: Array.isArray(rules) ? rules : rules?.rules || [],
            strategies: strategies?.strategies || [],
          });
        }
        fail("Company endpoint not found.", 404);
      }
      if (!["POST", "PATCH", "DELETE"].includes(req.method)) fail("Method unavailable.", 405);
      const origin = env.CRM_PUBLIC_ORIGIN || "http://" + host;
      const fetchSite = String(req.headers["sec-fetch-site"] || "").toLowerCase();
      if (fetchSite && !["same-origin", "none"].includes(fetchSite))
        fail("Request origin denied.", 403);
      if (req.headers.origin && req.headers.origin !== origin)
        fail("Request origin denied.", 403);
      if (
        env.CRM_PUBLIC_ORIGIN &&
        !["/api/login", "/api/setup", "/api/forgot-password", "/api/reset-password"].includes(path) &&
        req.headers.origin !== origin &&
        fetchSite !== "same-origin"
      )
        fail("Request origin denied.", 403);
      const maxBody = path === "/api/attachments" ? 8 * 1024 * 1024 : 1024 * 1024;
      const rawBytes = req.method === "DELETE" ? Buffer.alloc(0) : await rawBody(req, maxBody);
      const input = rawBytes.length ? parseBody(rawBytes) : {};
      if (!["/api/login", "/api/setup", "/api/forgot-password", "/api/reset-password", "/api/logout"].includes(path)) {
        enforceRateLimit(mutationRate, "mut:" + (token ? digest(token).slice(0, 16) : reqIp), res);
      }
      if (path === '/api/oreo/preferences' && req.method === 'PATCH') return send(200, await oreo.savePreferences(input));
      if (path === '/api/oreo/history' && req.method === 'DELETE') return send(200, await oreo.clear());
      if (path === '/api/oreo/messages' && req.method === 'POST') {
        enforceRateLimit(aiRate, "ai:" + (token ? digest(token).slice(0, 16) : reqIp), res, "Too many AI requests. Please wait a minute.");
        const controller = new AbortController();
        res.on('close', () => controller.abort());
        const emit = (event, value) => {
          if (res.destroyed) return;
          if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
          res.write(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`);
        };
        try { await oreo.ask(input, emit, controller.signal); }
        catch (error) {
          if (!res.headersSent) throw error;
          emit('error', { message: error.status ? error.message : 'The answer could not be completed. Try again.' });
        }
        return res.end();
      }
      if (path === "/api/forgot-password") {
        const addr = clientAddress(req);
        const account = String(input.email || "").trim().toLowerCase().slice(0, 254);
        const rate = await db.tx((q) =>
          hitPersistentRateLimit(q, "reset:" + addr, { limit: 10, windowMs: 10 * 60 * 1000 }),
        );
        if (!rate.allowed) {
          res.setHeader("Retry-After", rate.retryAfter);
          fail("Too many reset requests. Try again later.", 429);
        }
        const resetToken = await db.tx(async (q) => {
          const [user] = await q("SELECT id,email FROM staff WHERE email=? AND active=1", account);
          if (!user) return null;
          const raw = randomBytes(32).toString("hex");
          const exp = new Date(Date.now() + 30 * 60 * 1000).toISOString();
          await q(
            "INSERT INTO password_resets(token_hash,user_id,expires_at,used_at) VALUES(?,?,?,?)",
            digest(raw),
            user.id,
            exp,
            "",
          );
          return raw;
        });
        if (resetToken && commsCapabilities(env).emailConfigured) {
          const resetBase = env.CRM_PUBLIC_ORIGIN || `http://${host}`;
          await sendEmail(
            {
              to: account,
              subject: "RiskRule CRM Password Reset",
              text: [
                "A password reset was requested for your RiskRule CRM account.",
                "",
                `Reset token: ${resetToken}`,
                `Workspace: ${resetBase}`,
                "",
                "This token expires in 30 minutes and can only be used once.",
                "If you did not request this reset, you can safely ignore this email.",
              ].join("\n"),
            },
            env,
          ).catch((err) => {
            logger.warn("password reset email failed", { id, code: err?.code || err?.name || "email_error" });
          });
        }
        // Anti-enumeration: always return 200 ok. Only include token in explicit non-production test harness mode.
        return send(
          200,
          env.NODE_ENV !== "production" && env.CRM_TEST_RESET_TOKEN === "1" && resetToken
            ? { ok: true, resetToken }
            : { ok: true },
        );
      }
      if (path === "/api/reset-password") {
        const addr = clientAddress(req);
        const rate = await db.tx((q) =>
          hitPersistentRateLimit(q, "reset-confirm:" + addr, { limit: 10, windowMs: 10 * 60 * 1000 }),
        );
        if (!rate.allowed) {
          res.setHeader("Retry-After", rate.retryAfter);
          fail("Too many password reset attempts. Try again later.", 429);
        }
        const raw = String(input.token || "").trim();
        const nextPass = String(input.password || "");
        if (!raw || nextPass.length < 12 || nextPass.length > 256)
          fail("Provide a valid reset token and a password between 12 and 256 characters.");
        await db.tx(async (q) => {
          const [rec] = await q(
            "SELECT * FROM password_resets WHERE token_hash=? AND used_at='' AND expires_at>?",
            digest(raw),
            now(),
          );
          if (!rec) fail("Reset link is invalid or expired.", 400);
          const salt = randomBytes(16).toString("hex");
          const hash = salt + ":" + scryptSync(nextPass, salt, 64).toString("hex");
          await q("UPDATE staff SET hash=? WHERE id=?", hash, rec.userId);
          await q("UPDATE password_resets SET used_at=? WHERE token_hash=?", now(), rec.tokenHash);
          await q("DELETE FROM sessions WHERE user_id=?", rec.userId);
        });
        cache.invalidateAllSessions();
        bump();
        return send(200, { ok: true });
      }
      if (path === "/api/setup") {
        const addr = clientAddress(req);
        const account = String(input.email || "").trim().toLowerCase().slice(0, 254);
        const throttled = await db.tx(async (q) => {
          const rIp = await hitPersistentRateLimit(q, "ip:" + addr, {
            limit: 20,
            windowMs: 10 * 60 * 1000,
          });
          if (!rIp.allowed) return { scope: "ip", retryAfter: rIp.retryAfter };
          const rAcc = await hitPersistentRateLimit(q, "account:" + account, {
            limit: 8,
            windowMs: 10 * 60 * 1000,
          });
          if (!rAcc.allowed) return { scope: "account", retryAfter: rAcc.retryAfter };
          return null;
        });
        if (throttled) {
          res.setHeader("Retry-After", throttled.retryAfter);
          logger.warn("sign-in throttled", { id, scope: throttled.scope });
          fail("Too many sign-in attempts. Try again later.", 429);
        }
        const key = await db.tx(async (q) => {
          if (
            !localHost ||
            !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress)
          )
            fail("Create the Owner account from localhost.", 403);
          const ownerId = await bootstrap(q, input);
          await resetPersistentRateLimit(q, "ip:" + addr);
          await resetPersistentRateLimit(q, "account:" + account);
          bump();
          return signIn(q, ownerId, req);
        });
        byAddress.reset("ip:" + addr);
        byAccount.reset("account:" + account);
        res.setHeader("Set-Cookie", cookie(key, SESSION_SECONDS));
        return send(200, { ok: true });
      }
      if (path === "/api/login") {
        const addr = clientAddress(req);
        const account = String(input.email || "").trim().toLowerCase().slice(0, 254);
        const nowMs = Date.now();
        const windowMs = 10 * 60 * 1000;
        const rateStatus = (row, limit) => {
          if (!row) return { blocked: false };
          const start = Date.parse(row.windowStart);
          if (!Number.isFinite(start) || nowMs - start >= windowMs) return { blocked: false };
          if (Number(row.attempts || 0) >= limit) {
            return {
              blocked: true,
              retryAfter: Math.max(1, Math.ceil((start + windowMs - nowMs) / 1000)),
            };
          }
          return { blocked: false };
        };

        // 1. Batched read-only preflight: checks both rate limits + fetches user in 1 DB round-trip.
        const { rIpRow, rAccRow, user } = await db.tx(
          async (q) => {
            const [[rIpRow], [rAccRow], [user]] = await Promise.all([
              q("SELECT attempts,window_start FROM auth_rate_limits WHERE scope_key=?", "ip:" + addr),
              q("SELECT attempts,window_start FROM auth_rate_limits WHERE scope_key=?", "account:" + account),
              q("SELECT id,role,hash,totp_enabled,totp_secret,recovery_codes_hash FROM staff WHERE email=? AND active=1", account),
            ]);
            return { rIpRow, rAccRow, user };
          },
          { readOnly: true },
        );

        const ipCheck = rateStatus(rIpRow, 20);
        if (ipCheck.blocked) {
          res.setHeader("Retry-After", ipCheck.retryAfter);
          logger.warn("sign-in throttled", { id, scope: "ip" });
          fail("Too many sign-in attempts. Try again later.", 429);
        }
        const accCheck = rateStatus(rAccRow, 8);
        if (accCheck.blocked) {
          res.setHeader("Retry-After", accCheck.retryAfter);
          logger.warn("sign-in throttled", { id, scope: "account" });
          fail("Too many sign-in attempts. Try again later.", 429);
        }

        const recordFailure = async () => {
          await db.tx(async (q) => {
            await Promise.all([
              hitPersistentRateLimit(q, "ip:" + addr, { limit: 20, windowMs, nowMs }),
              hitPersistentRateLimit(q, "account:" + account, { limit: 8, windowMs, nowMs }),
            ]);
          });
        };

        const valid = verifyPassword(input.password, user?.hash ?? decoyHash());
        if (!user || !valid) {
          await recordFailure();
          fail("Incorrect email or password.", 401);
        }

        let updatedRecoveryHashes = null;
        if (user.totpEnabled) {
          const code = String(input.totp || "").trim();
          if (!code) {
            await recordFailure();
            const e = new Error("Enter your 6-digit authenticator code.");
            e.status = 401;
            e.totpRequired = true;
            throw e;
          }
          const okTotp = verifyTotp(user.totpSecret, code);
          let okRecovery = false;
          if (!okTotp) {
            const hashes = JSON.parse(user.recoveryCodesHash || "[]");
            const candidateHash = hashRecoveryCode(code);
            const idx = hashes.indexOf(candidateHash);
            if (idx >= 0) {
              okRecovery = true;
              hashes.splice(idx, 1);
              updatedRecoveryHashes = JSON.stringify(hashes);
            }
          }
          if (!okTotp && !okRecovery) {
            await recordFailure();
            fail("Invalid authenticator or recovery code.", 401);
          }
        }

        const wantState = input.includeState === true;
        const tag = stateTagFor(user.id);
        const cachedSnap = wantState && tag !== true ? cache.getSnapshot(tag) : undefined;

        const { key, statePayload } = await db.tx(
          async (q) => {
            const ops = [];
            if (updatedRecoveryHashes !== null) {
              ops.push(
                q("UPDATE staff SET recovery_codes_hash=? WHERE id=?", updatedRecoveryHashes, user.id),
              );
            }
            if (rIpRow) ops.push(resetPersistentRateLimit(q, "ip:" + addr));
            if (rAccRow) ops.push(resetPersistentRateLimit(q, "account:" + account));
            if (ops.length) await Promise.all(ops);
            const sessionKey = await signIn(q, user.id, req);
            let builtState = null;
            if (wantState && !cachedSnap) {
              builtState = await state(q, user.id, digest(sessionKey), { cache });
              if (syncError && builtState.me.role === "Owner") {
                builtState.notifications.unshift({
                  message: syncError,
                  kind: "page",
                  page: "Plans & Tiers",
                });
              }
              builtState = {
                ...builtState,
                portalEnabled: Boolean(portal),
                capabilities: commsCapabilities(env),
              };
            }
            return { key: sessionKey, statePayload: builtState };
          },
          { actor: { id: user.id, role: user.role } },
        );

        const newTokenDigest = digest(key);
        cache.setSession(newTokenDigest, { id: user.id, role: user.role });
        byAddress.reset("ip:" + addr);
        byAccount.reset("account:" + account);
        res.setHeader("Set-Cookie", cookie(key, SESSION_SECONDS));

        if (wantState) {
          if (cachedSnap) {
            return send(200, {
              ok: true,
              etag: tag === true ? "" : tag,
              state: JSON.parse(cachedSnap.raw.toString("utf8")),
            });
          }
          if (statePayload && tag !== true) {
            cache.setSnapshot(tag, compressBundle(Buffer.from(JSON.stringify(statePayload))));
          }
          return send(200, {
            ok: true,
            etag: tag === true ? "" : tag,
            state: statePayload,
          });
        }
        return send(200, { ok: true });
      }
      if (path === "/api/logout") {
        if (tokenDigest) await db.deleteSession(tokenDigest);
        cache.invalidateSession(tokenDigest);
        res.setHeader("Set-Cookie", cookie("", 0));
        return send(200, { ok: true });
      }
      if (path === "/api/attachments") {
        enforceRateLimit(uploadRate, "up:" + reqIp, res, "Upload rate limit reached. Try again in a minute.");
        const outcome = await db.tx(async (q) =>
          act(
            q,
            (await identify(q)).id,
            { ...input, action: "uploadAttachment" },
            { uploads, env },
          ),
        );
        bump();
        return send(201, { ok: true, ...outcome });
      }
      if (path === "/api/customers/merge" && req.method === "POST") {
        const outcome = await db.tx(async (q) => {
          const user = await identify(q);
          const [me] = await q("SELECT id,name,role,team FROM staff WHERE id=?", user.id);
          return mergeCustomers(q, me, input);
        });
        bump();
        return send(200, { ok: true, ...outcome });
      }
      if (path === "/api/personal-notes" && req.method === "POST") {
        const note = await db.tx(async (q) => {
          const user = await identify(q);
          return createPersonalNote(q, user, input);
        });
        return send(201, { ok: true, note });
      }
      if (/^\/api\/personal-notes\/[^/]+$/.test(path) && req.method === "PATCH") {
        const noteId = decodeURIComponent(path.split("/")[3]);
        const note = await db.tx(async (q) => {
          const user = await identify(q);
          return updatePersonalNote(q, user, noteId, input, {
            recordHistory: input.recordHistory !== false,
          });
        });
        return send(200, { ok: true, note });
      }
      if (/^\/api\/personal-notes\/[^/]+\/restore$/.test(path) && req.method === "POST") {
        const noteId = decodeURIComponent(path.split("/")[3]);
        const note = await db.tx(async (q) => {
          const user = await identify(q);
          return restorePersonalNote(q, user, noteId);
        });
        return send(200, { ok: true, note });
      }
      if (/^\/api\/personal-notes\/[^/]+$/.test(path) && req.method === "DELETE") {
        const noteId = decodeURIComponent(path.split("/")[3]);
        const purge = url.searchParams.get("purge") === "1";
        const out = await db.tx(async (q) => {
          const user = await identify(q);
          return purge
            ? purgePersonalNote(q, user, noteId)
            : softDeletePersonalNote(q, user, noteId);
        });
        return send(200, out);
      }
      if (path === "/api/complaints" && req.method === "POST") {
        const complaint = await db.tx(async (q) => {
          const user = await identify(q);
          const [me] = await q("SELECT id,name,role FROM staff WHERE id=?", user.id);
          return createComplaint(q, me, input);
        });
        return send(201, { ok: true, complaint });
      }
      if (/^\/api\/complaints\/[^/]+$/.test(path) && req.method === "PATCH") {
        const cmpId = decodeURIComponent(path.split("/")[3]);
        const complaint = await db.tx(async (q) => {
          const user = await identify(q);
          const [me] = await q("SELECT id,name,role FROM staff WHERE id=?", user.id);
          return updateComplaint(q, me, cmpId, input);
        });
        return send(200, { ok: true, complaint });
      }
      if (path === "/api/notifications/read" && req.method === "POST") {
        const out = await db.tx(async (q) => {
          const user = await identify(q);
          return markNotificationRead(q, user, input.id || "all");
        });
        return send(200, out);
      }
      if (path === "/api/hr/bulk-assign" && req.method === "POST") {
        const out = await db.tx(async (q) => {
          const user = await identify(q);
          const [me] = await q("SELECT id,name,role,team FROM staff WHERE id=?", user.id);
          return bulkAssignLeads(q, me, input);
        });
        bump();
        return send(200, { ok: true, ...out });
      }
      if (path === "/api/hr/lead-assignment-rules" && req.method === "POST") {
        const rules = await db.tx(async (q) => {
          const user = await identify(q);
          const [me] = await q("SELECT id,name,role,team FROM staff WHERE id=?", user.id);
          return saveLeadAssignmentRules(q, me, input);
        });
        bump();
        return send(200, { ok: true, rules });
      }
      if ((path === "/api/assistant/ask" || (path === '/api/action' && input.action === 'askRiskRule')) && req.method === "POST") {
        enforceRateLimit(aiRate, "ai:" + (token ? digest(token).slice(0, 16) : reqIp), res, "Too many AI requests. Please wait a minute.");
        const out = await oreo.legacy(input);
        bump();
        return send(200, { ok: true, ...out });
      }
      if (path.startsWith("/api/company/")) {
        enforceRateLimit(companyBridgeRate, "comp:" + reqIp, res, "Too many Company Platform requests. Please wait a minute.");
        const actor = await db.tx(async (q) => {
          const user = await identify(q);
          if (user.role !== "Owner") fail("You do not have permission for this action.", 403);
          const [me] = await q("SELECT id,name,role FROM staff WHERE id=?", user.id);
          return me;
        }, { readOnly: true });
        const auditCompany = async (action, subject, from = "", to = "") => {
          await db.tx((q) =>
            q("INSERT INTO audit VALUES(?,?,?,?,?,?,?)", randomBytes(16).toString("hex"), action, actor.name, String(from), String(to), String(subject), now()),
          );
        };
        if (path === "/api/company/sync" && req.method === "POST") {
          const syncOut = await companySync();
          await auditCompany("Synced RiskRule company", "Company Sync", "", `${syncOut.usersSynced}u/${syncOut.orgsSynced}o/${syncOut.paymentsSynced}p`);
          bump();
          return send(200, syncOut);
        }
        if (/^\/api\/company\/users\/[^/]+\/role$/.test(path) && req.method === "PATCH") {
          const targetId = decodeURIComponent(path.split("/")[4]);
          const out = await requireBridge().updateUserRole(targetId, input.role);
          await auditCompany("Updated company user role", targetId, "", String(input.role || ""));
          return send(200, { ok: true, user: out });
        }
        if (/^\/api\/company\/organizations\/[^/]+\/controls$/.test(path) && req.method === "PATCH") {
          const orgId = decodeURIComponent(path.split("/")[4]);
          const out = await requireBridge().updateOrganizationControls(orgId, input);
          await auditCompany("Updated company org controls", orgId, "", JSON.stringify(input).slice(0, 120));
          return send(200, { ok: true, ...out });
        }
        if (/^\/api\/company\/affiliates\/payouts\/[^/]+$/.test(path) && req.method === "PATCH") {
          const payoutId = decodeURIComponent(path.split("/")[5]);
          const out = await requireBridge().updateAffiliatePayoutStatus(payoutId, input.status, input.notes || "");
          await auditCompany("Updated company affiliate payout", payoutId, "", String(input.status || ""));
          companySync().then(() => bump()).catch(() => { });
          return send(200, out);
        }
        if (path === "/api/company/affiliates/direct-payout" && req.method === "POST") {
          const out = await requireBridge().directAffiliatePayout(input);
          await auditCompany("Issued direct company affiliate payout", String(input.affiliateId || ""), "", `₹${input.amount || 0}`);
          companySync().then(() => bump()).catch(() => { });
          return send(200, out);
        }
        if (path === "/api/company/settings" && req.method === "PATCH") {
          const out = await requireBridge().updateSetting(input.key, input.value);
          await auditCompany("Updated company setting", String(input.key || ""), "", String(input.value ?? "").slice(0, 120));
          return send(200, { ok: true, setting: out });
        }
        if (path === "/api/company/platform-rules" && req.method === "POST") {
          const out = await requireBridge().createPlatformRule(input);
          await auditCompany("Created platform rule", String(input.title || ""));
          return send(201, { ok: true, rule: out });
        }
        if (/^\/api\/company\/platform-rules\/[^/]+$/.test(path) && req.method === "PATCH") {
          const ruleId = decodeURIComponent(path.split("/")[4]);
          const out = await requireBridge().updatePlatformRule(ruleId, input);
          await auditCompany("Updated platform rule", ruleId);
          return send(200, { ok: true, rule: out });
        }
        if (/^\/api\/company\/platform-rules\/[^/]+$/.test(path) && req.method === "DELETE") {
          const ruleId = decodeURIComponent(path.split("/")[4]);
          const out = await requireBridge().deletePlatformRule(ruleId);
          await auditCompany("Deleted platform rule", ruleId);
          return send(200, { ok: true, ...out });
        }
        fail("Company operation not found.", 404);
      }
      if (path !== "/api/action") fail("Unknown operation.", 404);
      if (input.action === "sync") {
        const user = await db.tx(identify);
        if (user.role !== "Owner" || !portal)
          fail("Portal synchronization unavailable.", 403);
        try {
          return send(200, { ok: true, ...(await runSync()) });
        } catch {
          fail(syncError, 502);
        }
      }
      const outcome = await db.tx(async (q) =>
        act(q, (await identify(q)).id, input, {
          uploads,
          env,
          tokenDigest,
        }),
      );
      if (
        ["staff", "offboardEmployee", "revokeSession", "changePassword", "totpEnable", "totpDisable", "restoreBackup"].includes(
          input.action,
        )
      ) {
        cache.invalidateAllSessions();
      }
      bump();
      return send(200, { ok: true, ...outcome });
    } catch (error) {
      const conflict =
        error.code === "23505" ||
        String(error.message).includes("UNIQUE constraint");
      const status = error.status || (conflict ? 409 : 500);
      if (status === 500)
        logger.error("request failed", { id, code: error.code || error.name });
      if (res.headersSent) return res.end();
      send(
        status,
        error.status
          ? { error: error.message, ...(error.totpRequired ? { totpRequired: true } : {}) }
          : {
            error: conflict
              ? "A matching record already exists."
              : "Unable to complete the request.",
          },
      );
    }
  });
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 20000;
  server.requestTimeout = 30000;
  return {
    server,
    close: async () => {
      clearInterval(timer);
      clearInterval(companyTimer);
      events.closeAll();
      await coreDbPool?.end().catch(() => { });
      await db.close();
    },
    db,
  };
}

/* Starts listening and wires graceful shutdown so in-flight requests finish and the database closes cleanly. */
export async function run(env = process.env) {
  const port = Number(env.PORT || 4317);
  const location =
    env.DATABASE_URL ||
    env.CRM_DATABASE_FILE ||
    fileURLToPath(new URL("./data/crm.sqlite", import.meta.url));
  const host = env.HOST || "127.0.0.1";
  if (
    !["127.0.0.1", "localhost", "::1"].includes(host) &&
    !env.CRM_PUBLIC_ORIGIN?.startsWith("https://")
  )
    throw Error("Set an HTTPS CRM_PUBLIC_ORIGIN before external hosting.");
  const logger = createLogger({ level: env.CRM_LOG_LEVEL || "info" });
  const app = await makeServer({ location, env, logger });
  app.server.listen(port, host, () => {
    console.log("RiskRule CRM running at http://" + host + ":" + port + "/");
    // Pre-warm DB connection & shared reference caches in background so the first open doesn't pay cold DB latency.
    app.db
      .tx(async (q) => {
        await q("SELECT 1");
      }, { readOnly: true })
      .catch(() => { });
  });
  let stopping = false;
  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    logger.info("shutting down", { signal });
    const force = setTimeout(() => process.exit(1), 10000).unref();
    app.server.close(async () => {
      await app.close();
      clearTimeout(force);
      process.exit(0);
    });
    app.server.closeIdleConnections?.();
  };
  process.on("SIGINT", () => stop("SIGINT"));
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("unhandledRejection", (reason) =>
    logger.error("unhandled rejection", { code: reason?.code || reason?.name }),
  );
  return app;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await run();
