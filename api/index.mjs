import { makeServer } from "../server.mjs";
import { createLogger } from "../lib/logger.mjs";

let appPromise;
let runtimeEnv;

function allowedVercelHosts() {
  return new Set(
    [
      process.env.VERCEL_URL,
      process.env.VERCEL_BRANCH_URL,
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
    ].filter(Boolean),
  );
}

export function resolveServerlessLocation(env = process.env) {
  if (env.VERCEL === "1" && !env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is required when deploying RiskRule CRM on Vercel.",
    );
  }
  return env.DATABASE_URL || env.CRM_DATABASE_FILE || "/tmp/crm.sqlite";
}

function getApp(req) {
  if (!appPromise) {
    const host =
      process.env.VERCEL_PROJECT_PRODUCTION_URL ||
      process.env.VERCEL_URL ||
      req.headers.host;
    runtimeEnv = {
      ...process.env,
      CRM_TRUST_PROXY: process.env.CRM_TRUST_PROXY || "1",
      CRM_PUBLIC_ORIGIN:
        process.env.CRM_PUBLIC_ORIGIN || (host ? `https://${host}` : undefined),
    };
    const location = resolveServerlessLocation(runtimeEnv);
    const logger = createLogger({ level: runtimeEnv.CRM_LOG_LEVEL || "info" });
    appPromise = makeServer({ location, env: runtimeEnv, logger }).catch((err) => {
      appPromise = undefined;
      throw err;
    });
  }
  if (
    !process.env.CRM_PUBLIC_ORIGIN &&
    req.headers.host &&
    (allowedVercelHosts().has(req.headers.host) || req.headers.host.endsWith(".vercel.app"))
  ) {
    runtimeEnv.CRM_PUBLIC_ORIGIN = `https://${req.headers.host}`;
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp(req);
  await new Promise((resolve) => {
    res.once("finish", resolve);
    res.once("close", resolve);
    app.server.emit("request", req, res);
  });
}
