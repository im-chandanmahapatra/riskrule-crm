import { makeServer } from "../server.mjs";
import { createLogger } from "../lib/logger.mjs";

let appPromise;

function getApp(req) {
  if (!appPromise) {
    const host = req.headers.host || process.env.VERCEL_URL;
    const env = {
      ...process.env,
      CRM_TRUST_PROXY: process.env.CRM_TRUST_PROXY || "1",
      CRM_PUBLIC_ORIGIN:
        process.env.CRM_PUBLIC_ORIGIN || (host ? `https://${host}` : undefined),
    };
    const location = env.DATABASE_URL || env.CRM_DATABASE_FILE || "/tmp/crm.sqlite";
    const logger = createLogger({ level: env.CRM_LOG_LEVEL || "info" });
    appPromise = makeServer({ location, env, logger }).catch((err) => {
      appPromise = undefined;
      throw err;
    });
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
