import { fail } from "./validation.mjs";

/**
 * Server-only HTTP bridge to the RiskRule_company backend (/api/admin/* & /api/platform-rules/*).
 * Handles JWT session login, double-submit CSRF cookie binding, bounded retries,
 * and fail-closed error sanitization without modifying RiskRule_company.
 */
export function hasCompanyBridgeConfig(env = process.env) {
  const url = String(env.RISKRULE_API_URL || "").trim();
  const hasCreds = Boolean(env.RISKRULE_ADMIN_EMAIL && env.RISKRULE_ADMIN_PASSWORD);
  const hasToken = Boolean(env.RISKRULE_ADMIN_TOKEN);
  return Boolean(url && (hasCreds || hasToken));
}

function normalizeBaseUrl(raw) {
  const val = String(raw || "").trim();
  if (!val) return "";
  let parsed;
  try {
    parsed = new URL(val);
  } catch {
    throw new Error("RISKRULE_API_URL must be a valid http(s) URL.");
  }
  const isLocal = ["127.0.0.1", "localhost", "::1"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocal)) {
    throw new Error("RISKRULE_API_URL must use HTTPS for non-local hosts.");
  }
  return parsed.origin + parsed.pathname.replace(/\/$/, "");
}

function extractSetCookies(headers) {
  if (typeof headers?.getSetCookie === "function") {
    return headers.getSetCookie();
  }
  const single = headers?.get?.("set-cookie");
  return single ? [single] : [];
}

function updateCookieJar(jar, headers) {
  for (const raw of extractSetCookies(headers)) {
    const first = String(raw).split(";")[0];
    const eq = first.indexOf("=");
    if (eq > 0) {
      const name = first.slice(0, eq).trim();
      const val = first.slice(eq + 1).trim();
      if (val) jar.set(name, val);
      else jar.delete(name);
    }
  }
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

function qs(params = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export function createCompanyBridge(env = process.env, dependencies = {}) {
  const fetchImpl = dependencies.fetch ?? fetch;
  const timeoutMs = Number(env.RISKRULE_BRIDGE_TIMEOUT_MS || 10000);
  const baseUrl = env.RISKRULE_API_URL ? normalizeBaseUrl(env.RISKRULE_API_URL) : "";
  const adminEmail = String(env.RISKRULE_ADMIN_EMAIL || "").trim();
  const adminPassword = String(env.RISKRULE_ADMIN_PASSWORD || "");
  const staticToken = String(env.RISKRULE_ADMIN_TOKEN || "").trim();

  let token = staticToken;
  let csrfToken = "";
  let loginPromise = null;
  const cookies = new Map();
  if (staticToken) cookies.set("token", staticToken);

  function isConfigured() {
    return Boolean(baseUrl && ((adminEmail && adminPassword) || staticToken));
  }

  function ensureConfigured() {
    if (!isConfigured()) {
      fail(
        "RiskRule company bridge is not configured. Set RISKRULE_API_URL and SUPER_ADMIN credentials.",
        503,
      );
    }
  }

  async function rawFetch(path, options = {}) {
    ensureConfigured();
    const url = `${baseUrl}${path}`;
    const headers = {
      Accept: "application/json",
      ...(options.headers || {}),
    };
    const cookieStr = cookieHeader(cookies);
    if (cookieStr) headers.Cookie = cookieStr;
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetchImpl(url, {
      ...options,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
    });
    updateCookieJar(cookies, res.headers);
    return res;
  }

  async function fetchCsrf() {
    const res = await rawFetch("/api/auth/csrf", { method: "GET" });
    if (!res.ok) {
      await res.body?.cancel();
      fail(`RiskRule company CSRF handshake failed (HTTP ${res.status}).`, 502);
    }
    const data = await res.json().catch(() => ({}));
    if (!data?.csrfToken) {
      fail("RiskRule company CSRF token missing in response.", 502);
    }
    csrfToken = data.csrfToken;
    return csrfToken;
  }

  async function login() {
    if (loginPromise) return loginPromise;
    loginPromise = (async () => {
      ensureConfigured();
      if (!adminEmail || !adminPassword) {
        if (!staticToken) fail("RiskRule admin credentials are missing.", 503);
        token = staticToken;
        cookies.set("token", staticToken);
        await fetchCsrf();
        return token;
      }
      // Clear stale session before fresh CSRF + login
      token = "";
      cookies.delete("token");
      csrfToken = "";
      await fetchCsrf();
      const res = await rawFetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({ email: adminEmail, password: adminPassword }),
      });
      const payload = await res.json().catch(() => ({}));
      const sessionTok = cookies.get("token") || payload?.token || "";
      if (!res.ok || !sessionTok) {
        const msg =
          res.status === 401 || res.status === 403
            ? "RiskRule SUPER_ADMIN authentication failed. Verify RISKRULE_ADMIN_EMAIL and RISKRULE_ADMIN_PASSWORD."
            : `RiskRule company login failed (HTTP ${res.status}).`;
        fail(msg, 502);
      }
      token = sessionTok;
      cookies.set("token", token);
      // Re-fetch CSRF bound to the new authenticated `token` cookie (doubleCsrf session binding).
      await fetchCsrf();
      return token;
    })().finally(() => {
      loginPromise = null;
    });
    return loginPromise;
  }

  async function request(method, path, body = undefined) {
    ensureConfigured();
    if (!token) await login();
    const isMutating = !["GET", "HEAD", "OPTIONS"].includes(method);
    if (isMutating && !csrfToken) await fetchCsrf();

    for (let attempt = 0; attempt < 2; attempt++) {
      const headers = {};
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (isMutating) headers["x-csrf-token"] = csrfToken;

      let res;
      try {
        res = await rawFetch(path, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
      } catch (err) {
        if (err?.status) throw err;
        fail("Unable to reach RiskRule company backend.", 502);
      }

      if (res.status === 401 && attempt === 0 && adminEmail && adminPassword) {
        await res.body?.cancel();
        await login();
        continue;
      }

      if (res.status === 403 && isMutating && attempt === 0) {
        const errPayload = await res.json().catch(() => ({}));
        if (errPayload?.code === "INVALID_CSRF_TOKEN") {
          await fetchCsrf();
          continue;
        }
        fail(errPayload?.error || "RiskRule company action forbidden.", 403);
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        fail(
          data?.error || `RiskRule company request failed (HTTP ${res.status}).`,
          res.status >= 400 && res.status < 500 ? res.status : 502,
        );
      }
      return data;
    }
    fail("RiskRule company request could not be completed.", 502);
  }

  return {
    isConfigured,
    getBaseUrl: () => baseUrl,
    async health() {
      if (!isConfigured()) return { configured: false, reachable: false };
      try {
        const res = await rawFetch("/api/health", { method: "GET" });
        const json = await res.json().catch(() => ({}));
        return { configured: true, reachable: res.ok, status: res.status, upstream: json };
      } catch {
        return { configured: true, reachable: false, status: 0 };
      }
    },
    // Admin Overview & Revenue
    getStats: () => request("GET", "/api/admin/stats"),
    getStatsCharts: (period = "daily") =>
      request("GET", `/api/admin/stats/charts${qs({ period })}`),
    getStatsActivity: () => request("GET", "/api/admin/stats/activity"),
    getRevenueSummary: () => request("GET", "/api/admin/revenue/summary"),

    // Users & Roles
    listUsers: (params) => request("GET", `/api/admin/users/list${qs(params)}`),
    getUserDetail: (id) => request("GET", `/api/admin/users/${encodeURIComponent(id)}/detail`),
    updateUserRole: (id, role) =>
      request("PATCH", `/api/admin/users/${encodeURIComponent(id)}/role`, { role }),
    deleteUser: (id) => request("DELETE", `/api/admin/users/${encodeURIComponent(id)}`),

    // Organizations
    listOrganizations: (params) =>
      request("GET", `/api/admin/organizations${qs(params)}`),
    getOrganizationDetail: (id) =>
      request("GET", `/api/admin/organizations/${encodeURIComponent(id)}`),
    updateOrganizationControls: (id, controls) =>
      request("PATCH", `/api/admin/organizations/${encodeURIComponent(id)}/controls`, controls),

    // Affiliates & Payouts
    getAffiliateStats: () => request("GET", "/api/admin/affiliates/stats"),
    listAffiliates: (params) =>
      request("GET", `/api/admin/affiliates/list${qs(params)}`),
    listAffiliatePayouts: (params) =>
      request("GET", `/api/admin/affiliates/payouts${qs(params)}`),
    updateAffiliatePayoutStatus: (id, status, notes = "") =>
      request("PATCH", `/api/admin/affiliates/payouts/${encodeURIComponent(id)}/status`, {
        status,
        notes,
      }),
    directAffiliatePayout: (payload) =>
      request("POST", "/api/admin/affiliates/direct-payout", payload),
    listAffiliateReferrals: (params) =>
      request("GET", `/api/admin/affiliates/referrals${qs(params)}`),

    // Trades, Brokers, AI, Strategies, Audit, Settings
    listBrokers: () => request("GET", "/api/admin/brokers"),
    listTrades: (params) => request("GET", `/api/admin/trades${qs(params)}`),
    listTradesByUser: (params) =>
      request("GET", `/api/admin/trades/by-user${qs(params)}`),
    listAiInsights: (params) =>
      request("GET", `/api/admin/ai-insights${qs(params)}`),
    listAuditLogs: (params) =>
      request("GET", `/api/admin/audit-logs${qs(params)}`),
    getSettings: () => request("GET", "/api/admin/settings"),
    updateSetting: (key, value) =>
      request("PATCH", "/api/admin/settings", { key, value }),
    listStrategies: (params) =>
      request("GET", `/api/admin/strategies${qs(params)}`),
    createDefaultStrategy: (payload) =>
      request("POST", "/api/admin/strategies/default", payload),
    updateStrategy: (id, payload) =>
      request("PATCH", `/api/admin/strategies/${encodeURIComponent(id)}`, payload),
    deleteStrategy: (id) =>
      request("DELETE", `/api/admin/strategies/${encodeURIComponent(id)}`),

    // Platform Rules (/api/platform-rules)
    listPlatformRules: () => request("GET", "/api/platform-rules"),
    createPlatformRule: (payload) => request("POST", "/api/platform-rules", payload),
    updatePlatformRule: (id, payload) =>
      request("PATCH", `/api/platform-rules/${encodeURIComponent(id)}`, payload),
    deletePlatformRule: (id) =>
      request("DELETE", `/api/platform-rules/${encodeURIComponent(id)}`),
  };
}
