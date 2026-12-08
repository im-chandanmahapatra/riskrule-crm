import http from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes, createHash, scryptSync } from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";
import { openStore, migrations } from "./store.mjs";
import { act, state, bootstrap, verifyPassword, fail, now } from "./crm.mjs";
import {
  createSupportTicketRecord,
  verifySupportWebhook,
  ticketVisible,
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
  sendJson,
  createStaticServer,
  rawBody,
  parseBody,
} from "./lib/http.mjs";
import {
  createRateLimiter,
  hitPersistentRateLimit,
  resetPersistentRateLimit,
} from "./lib/rate-limit.mjs";
import { verifyTotp, hashRecoveryCode } from "./lib/totp.mjs";
import { createLogger, silentLogger } from "./lib/logger.mjs";
import { seedDemo } from "./lib/demo.mjs";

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
const publicDir = fileURLToPath(new URL("./public/", import.meta.url));
const SESSION_SECONDS = 12 * 3600;

export async function makeServer({ location, env = {}, demo = false, logger = silentLogger }) {
  if (demo && location !== ":memory:")
    throw Error("Use an isolated memory database for demo mode.");
  const db = await openStore(location, env);
  const uploads = createUploadStore(location);
  const events = createEventBus();
  const messaging = demo ? null : whatsAppSettings(env);
  const portal = demo ? null : createPortal(env);
  const sync = createSync(db, portal);
  const serveStatic = createStaticServer(publicDir);
  const started = Date.now();
  const secure = env.CRM_PUBLIC_ORIGIN?.startsWith("https://") === true;
  const trustProxy = env.CRM_TRUST_PROXY === "1";
  // Failed sign-ins are throttled per network address and, separately, per account.
  const byAddress = createRateLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });
  const byAccount = createRateLimiter({ limit: 8, windowMs: 10 * 60 * 1000 });
  let syncError = "";
  /* Several processes share one database on serverless hosts (Vercel) or when CRM_MULTI_INSTANCE=1.
     A process-local counter cannot see changes made by the others, so there the snapshot tag is a
     hash of the snapshot itself: still a cheap 304 for the browser, and always correct. */
  const multiInstance = env.VERCEL === "1" || env.CRM_MULTI_INSTANCE === "1";
  /* Bumped after every committed change. It lets GET /api/state answer "unchanged" without building
     the snapshot when one server process owns the database. */
  let revision = 0;
  const bump = () => {
    revision++;
    if (!multiInstance) events.broadcast("update", { revision });
  };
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
    ? setInterval(() => runSync().catch(() => {}), 60000).unref()
    : null;
  const demoId = demo ? await seedDemo(db) : undefined;

  const sessionCookie = demo ? "crm_demo_session" : "crm_session";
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
  async function signIn(q, userId, req = null) {
    const token = randomBytes(32).toString("hex");
    const ts = now();
    await q("DELETE FROM sessions WHERE expires<=?", ts);
    await q(
      "INSERT INTO sessions(token,user_id,expires,created_at,last_seen_at,user_agent,ip_address) VALUES(?,?,?,?,?,?,?)",
      digest(token),
      userId,
      new Date(Date.now() + SESSION_SECONDS * 1000).toISOString(),
      ts,
      ts,
      req ? String(req.headers["user-agent"] || "").slice(0, 180) : "",
      req ? clientAddress(req).slice(0, 64) : "",
    );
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
      if (path === "/webhooks/whatsapp" && messaging) {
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
          ).catch(() => {});
          throw err;
        }
      }
      if (path === "/webhooks/riskrule") {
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
          ).catch(() => {});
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
      if (req.method === "GET" && path === "/demo" && demo && localHost) {
        const asRole = url.searchParams.get("as");
        const targetId = await db.tx(async (q) => {
          if (asRole === "employee") {
            const [emp] = await q(
              "SELECT id FROM staff WHERE role='Employee' AND active=1 ORDER BY name LIMIT 1",
            );
            return emp?.id || demoId;
          }
          if (asRole === "hr") {
            const [hr] = await q(
              "SELECT id FROM staff WHERE role='HR' AND active=1 LIMIT 1",
            );
            return hr?.id || demoId;
          }
          if (asRole === "manager") {
            const [mgr] = await q(
              "SELECT id FROM staff WHERE role='Manager' AND active=1 LIMIT 1",
            );
            return mgr?.id || demoId;
          }
          return demoId;
        });
        res.setHeader("Set-Cookie", cookie(await db.tx((q) => signIn(q, targetId)), SESSION_SECONDS));
        res.writeHead(302, { Location: "/" });
        return res.end();
      }
      if (decodeURIComponent(path).startsWith('/oreo/preview') && (env.NODE_ENV==='production'||env.VERCEL||env.OREO_DEV_PREVIEW!=='1')) fail('Page unavailable.',404);
      if(path==='/api/oreo/preview-config'&&req.method==='GET'){
        if(env.NODE_ENV==='production'||env.VERCEL||env.OREO_DEV_PREVIEW!=='1'||!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))fail('Page unavailable.',404);
        return send(200,{enabled:true});
      }
      if ((req.method === "GET" || req.method === "HEAD") && !path.startsWith("/api/"))
        return await serveStatic(req, res, path);
      if (!path.startsWith("/api/")) fail("Page unavailable.", 404);
      const token = (req.headers.cookie || "").match(sessionPattern)?.[1] || "";
      async function identify(q) {
        const [s] = await q(
          "SELECT staff.id,staff.role FROM sessions JOIN staff ON sessions.user_id=staff.id WHERE token=? AND expires>? AND staff.active=1",
          digest(token),
          now(),
        );
        if (!s) fail("Please sign in.", 401);
        await q.setActor?.(s);
        return s;
      }
      const oreo = createCompanion({ db, env, identify });
      if (path.startsWith('/api/oreo/')) {
        if (env.OREO_ENABLED === '0' || ((env.VERCEL || env.NODE_ENV === 'production') && env.OREO_ENABLED !== '1')) fail('Companion is disabled.', 404);
        await db.tx(identify, { readOnly: true });
        await oreo.checkDatabase();
        if (req.method === 'GET' && path === '/api/oreo/preferences') return send(200, {...await oreo.preferences(), capabilities:{three:env.OREO_3D_ENABLED!=='0',voice:false,preview:env.OREO_DEV_PREVIEW==='1'&&env.NODE_ENV!=='production'&&!env.VERCEL}});
        if (req.method === 'GET' && path === '/api/oreo/history') return send(200, await oreo.history());
      }
      if (req.method === "GET" && path === "/api/setup")
        return send(200, {
          required: await db.tx(
            async (q) => !(await q("SELECT id FROM staff LIMIT 1")).length,
            { readOnly: true },
          ),
          demoMode: Boolean(demo && localHost),
        });
      if (req.method === "GET" && path === "/api/events") {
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
            const staffRows = (await q("SELECT id,role,team,active FROM staff")).map((u) => ({
              ...u,
              active: Boolean(u.active),
            }));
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
        const bytes = uploads.read(meta.storageKey);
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
          const page = Math.max(1, Number(url.searchParams.get("page") || 1));
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25)));
          const qStr = String(url.searchParams.get("q") || "").trim().toLowerCase();
          const stageFilter = String(url.searchParams.get("stage") || "").trim();
          const full = await state(q, user.id, digest(token));
          const filtered = full.leads.filter((l) => {
            if (l.archivedAt) return false;
            if (stageFilter && l.stage !== stageFilter) return false;
            if (qStr) {
              return [l.name, l.email, l.phone, l.customerCode, l.source]
                .join(" ")
                .toLowerCase()
                .includes(qStr);
            }
            return true;
          });
          const offset = (page - 1) * limit;
          return {
            items: filtered.slice(offset, offset + limit),
            total: filtered.length,
            page,
            limit,
            pages: Math.max(1, Math.ceil(filtered.length / limit)),
          };
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/tickets") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const page = Math.max(1, Number(url.searchParams.get("page") || 1));
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25)));
          const statusFilter = String(url.searchParams.get("status") || "").trim();
          const priorityFilter = String(url.searchParams.get("priority") || "").trim();
          const qStr = String(url.searchParams.get("q") || "").trim().toLowerCase();
          const full = await state(q, user.id, digest(token));
          const filtered = full.tickets.filter((t) => {
            if (statusFilter && t.status !== statusFilter) return false;
            if (priorityFilter && t.priority !== priorityFilter) return false;
            if (qStr) {
              return [t.code, t.customerName, t.customerEmail, t.subject, t.category, t.broker]
                .join(" ")
                .toLowerCase()
                .includes(qStr);
            }
            return true;
          });
          const offset = (page - 1) * limit;
          return {
            items: filtered.slice(offset, offset + limit),
            total: filtered.length,
            page,
            limit,
            pages: Math.max(1, Math.ceil(filtered.length / limit)),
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
          const all = (await q("SELECT * FROM audit ORDER BY at DESC LIMIT 1000")).map(
            (a) => ({ ...a, from: a.previous, to: a.recipient }),
          );
          const filtered = qStr
            ? all.filter((a) =>
                [a.action, a.subject, a.actor, a.from, a.to]
                  .join(" ")
                  .toLowerCase()
                  .includes(qStr),
              )
            : all;
          const offset = (page - 1) * limit;
          return {
            items: filtered.slice(offset, offset + limit),
            total: filtered.length,
            page,
            limit,
            pages: Math.max(1, Math.ceil(filtered.length / limit)),
          };
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/state") {
        // Identify and build the snapshot in one transaction: one connection checkout, fewer round trips.
        const snapshot = await db.tx(
          async (q) => {
            const user = await identify(q);
            // Time-based parts of the snapshot (due today, 24-hour assignment notices) are covered by the date and hour.
            const tag = multiInstance
              ? true
              : `"${revision}.${today()}.${Math.floor(Date.now() / 3600000)}.${syncError ? 1 : 0}.${user.id}"`;
            if (tag !== true && req.headers["if-none-match"] === tag) return { tag };
            return { tag, result: await state(q, user.id, digest(token)) };
          },
          { readOnly: true },
        );
        if (!snapshot.result) {
          res.writeHead(304, { ETag: snapshot.tag, "Cache-Control": "no-store" });
          return res.end();
        }
        const { result } = snapshot;
        if (syncError && result.me.role === "Owner")
          result.notifications.unshift({
            message: syncError,
            kind: "page",
            page: "Plans & Tiers",
          });
        res.setHeader(
          "Server-Timing",
          "app;dur=" + Math.round(Number(process.hrtime.bigint() - began) / 1e5) / 10,
        );
        return send(200, { ...result, portalEnabled: Boolean(portal) }, { etag: snapshot.tag });
      }
      if (req.method === "GET" && path === "/api/bootstrap") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          return getBootstrap(q, user.id);
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/dashboard") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          return getDashboard(q, user.id);
        }, { readOnly: true });
        return send(200, result);
      }
      if (req.method === "GET" && path === "/api/customers") {
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const users = await q("SELECT id,name,role,team,active FROM staff");
          const me = users.find((u) => u.id === user.id);
          const page = Math.max(1, Number(url.searchParams.get("page") || 1));
          const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25)));
          const query = String(url.searchParams.get("q") || "");
          return listCustomers(q, me, users, { query, page, limit });
        });
        return send(200, result);
      }
      if (req.method === "GET" && /^\/api\/customers\/[^/]+\/360$/.test(path)) {
        const custKey = decodeURIComponent(path.split("/")[3]);
        const result = await db.tx(async (q) => {
          const user = await identify(q);
          const users = await q("SELECT id,name,role,team,active FROM staff");
          const me = users.find((u) => u.id === user.id);
          return getCustomer360(q, me, users, custKey);
        });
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
      if (!["POST", "PATCH", "DELETE"].includes(req.method)) fail("Method unavailable.", 405);
      const origin = env.CRM_PUBLIC_ORIGIN || "http://" + host;
      const fetchSite = String(req.headers["sec-fetch-site"] || "").toLowerCase();
      if (fetchSite && !["same-origin", "none"].includes(fetchSite))
        fail("Request origin denied.", 403);
      if (req.headers.origin && req.headers.origin !== origin)
        fail("Request origin denied.", 403);
      if (
        env.CRM_PUBLIC_ORIGIN &&
        (["/api/action", "/api/attachments", "/api/logout"].includes(path) || path.startsWith('/api/oreo/')) &&
        req.headers.origin !== origin &&
        fetchSite !== "same-origin"
      )
        fail("Request origin denied.", 403);
      const maxBody = path === "/api/attachments" ? 8 * 1024 * 1024 : 1024 * 1024;
      const rawBytes = req.method === "DELETE" ? Buffer.alloc(0) : await rawBody(req, maxBody);
      const input = rawBytes.length ? parseBody(rawBytes) : {};
      if (path === '/api/oreo/preferences' && req.method === 'PATCH') return send(200, await oreo.savePreferences(input));
      if (path === '/api/oreo/history' && req.method === 'DELETE') return send(200, await oreo.clear());
      if (path === '/api/oreo/messages' && req.method === 'POST') {
        const controller = new AbortController();
        res.on('close', () => controller.abort());
        const emit = (event, value) => {
          if (res.destroyed) return;
          if (!res.headersSent) res.writeHead(200, {'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store','X-Accel-Buffering':'no'});
          res.write(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`);
        };
        try { await oreo.ask(input, emit, controller.signal); }
        catch (error) {
          if (!res.headersSent) throw error;
          emit('error', {message:error.status ? error.message : 'The answer could not be completed. Try again.'});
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
        // Anti-enumeration: always return 200 ok. Only include token in explicit test harness mode.
        return send(
          200,
          env.CRM_TEST_RESET_TOKEN === "1" && resetToken
            ? { ok: true, resetToken }
            : { ok: true },
        );
      }
      if (path === "/api/reset-password") {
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
        bump();
        return send(200, { ok: true });
      }
      if (path === "/api/login" || path === "/api/setup") {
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
          if (path === "/api/setup") {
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
          }
          const [user] = await q("SELECT * FROM staff WHERE email=? AND active=1", account);
          const valid = verifyPassword(input.password, user?.hash ?? decoyHash());
          if (!user || !valid) fail("Incorrect email or password.", 401);
          if (user.totpEnabled) {
            const code = String(input.totp || "").trim();
            if (!code) {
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
                await q(
                  "UPDATE staff SET recovery_codes_hash=? WHERE id=?",
                  JSON.stringify(hashes),
                  user.id,
                );
              }
            }
            if (!okTotp && !okRecovery) fail("Invalid authenticator or recovery code.", 401);
          }
          await resetPersistentRateLimit(q, "ip:" + addr);
          await resetPersistentRateLimit(q, "account:" + account);
          return signIn(q, user.id, req);
        });
        byAddress.reset("ip:" + addr);
        byAccount.reset("account:" + account);
        res.setHeader("Set-Cookie", cookie(key, SESSION_SECONDS));
        return send(200, { ok: true });
      }
      if (path === "/api/logout") {
        await db.tx((q) => q("DELETE FROM sessions WHERE token=?", digest(token)));
        res.setHeader("Set-Cookie", cookie("", 0));
        return send(200, { ok: true });
      }
      if (path === "/api/attachments") {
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
        const out = await oreo.legacy(input);
        bump();
        return send(200, { ok: true, ...out });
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
          tokenDigest: digest(token),
        }),
      );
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
      events.closeAll();
      await db.close();
    },
    db,
  };
}

/* Starts listening and wires graceful shutdown so in-flight requests finish and the database closes cleanly. */
export async function run(env = process.env, argv = process.argv) {
  const demo = argv.includes("--demo");
  const port = Number(env.PORT || (demo ? 4318 : 4317));
  const location = demo
    ? ":memory:"
    : env.DATABASE_URL ||
      env.CRM_DATABASE_FILE ||
      fileURLToPath(new URL("./data/crm.sqlite", import.meta.url));
  const host = demo ? "127.0.0.1" : env.HOST || "127.0.0.1";
  if (
    !["127.0.0.1", "localhost", "::1"].includes(host) &&
    !env.CRM_PUBLIC_ORIGIN?.startsWith("https://")
  )
    throw Error("Set an HTTPS CRM_PUBLIC_ORIGIN before external hosting.");
  const logger = createLogger({ level: env.CRM_LOG_LEVEL || "info" });
  const app = await makeServer({ location, env, demo, logger });
  app.server.listen(port, host, () =>
    console.log("RiskRule CRM running at http://" + host + ":" + port + (demo ? "/demo" : "/")),
  );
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
