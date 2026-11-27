import http from "node:http";
import { readFileSync } from "node:fs";
import { randomBytes, createHash, scryptSync } from "node:crypto";
import { pathToFileURL, fileURLToPath } from "node:url";
import { openStore, migrations } from "./store.mjs";
import { act, state, bootstrap, verifyPassword, fail, now } from "./crm.mjs";
import { today } from "./validation.mjs";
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
import { createRateLimiter } from "./lib/rate-limit.mjs";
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
  const db = await openStore(location);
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
  async function signIn(q, userId) {
    const token = randomBytes(32).toString("hex");
    await q("DELETE FROM sessions WHERE expires<=?", now());
    await q(
      "INSERT INTO sessions VALUES(?,?,?)",
      digest(token),
      userId,
      new Date(Date.now() + SESSION_SECONDS * 1000).toISOString(),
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
        res.setHeader("Set-Cookie", cookie(await db.tx((q) => signIn(q, demoId)), SESSION_SECONDS));
        res.writeHead(302, { Location: "/" });
        return res.end();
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
        return s;
      }
      if (req.method === "GET" && path === "/api/setup")
        return send(200, {
          required: await db.tx(
            async (q) => !(await q("SELECT id FROM staff LIMIT 1")).length,
            { readOnly: true },
          ),
        });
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
            return { tag, result: await state(q, user.id) };
          },
          { readOnly: true },
        );
        if (!snapshot.result) {
          res.writeHead(304, { ETag: snapshot.tag, "Cache-Control": "no-store" });
          return res.end();
        }
        const { result } = snapshot;
        if (syncError && result.me.role === "Owner")
          result.notifications.unshift({ message: syncError });
        res.setHeader(
          "Server-Timing",
          "app;dur=" + Math.round(Number(process.hrtime.bigint() - began) / 1e5) / 10,
        );
        return send(200, { ...result, portalEnabled: Boolean(portal) }, { etag: snapshot.tag });
      }
      if (req.method !== "POST") fail("Method unavailable.", 405);
      const origin = env.CRM_PUBLIC_ORIGIN || "http://" + host;
      if (req.headers.origin && req.headers.origin !== origin)
        fail("Request origin denied.", 403);
      const input = parseBody(await rawBody(req));
      if (path === "/api/login" || path === "/api/setup") {
        const addr = clientAddress(req);
        const account = String(input.email || "").trim().toLowerCase().slice(0, 254);
        for (const [limiter, key] of [
          [byAddress, "ip:" + addr],
          [byAccount, "account:" + account],
        ]) {
          const { allowed, retryAfter } = limiter.hit(key);
          if (!allowed) {
            res.setHeader("Retry-After", retryAfter);
            logger.warn("sign-in throttled", { id, scope: key.split(":")[0] });
            fail("Too many sign-in attempts. Try again later.", 429);
          }
        }
        const key = await db.tx(async (q) => {
          if (path === "/api/setup") {
            if (
              !localHost ||
              !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress)
            )
              fail("Create the Owner account from localhost.", 403);
            const ownerId = await bootstrap(q, input);
            bump();
            return signIn(q, ownerId);
          }
          const [user] = await q("SELECT * FROM staff WHERE email=? AND active=1", account);
          const valid = verifyPassword(input.password, user?.hash ?? decoyHash());
          if (!user || !valid) fail("Incorrect email or password.", 401);
          return signIn(q, user.id);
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
      const outcome = await db.tx(async (q) => act(q, (await identify(q)).id, input));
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
          ? { error: error.message }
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
    console.log("CRM running at http://" + host + ":" + port + (demo ? "/demo" : "/")),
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
