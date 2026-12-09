/* Emergency Owner / Staff Password Recovery CLI (RR-302).
   Usage:
     NEW_OWNER_PASSWORD="your-12+-char-password" npm run reset-owner-password
     NEW_OWNER_PASSWORD="your-12+-char-password" npm run reset-owner-password -- --email=manager@example.com
     NEW_OWNER_PASSWORD="your-12+-char-password" npm run reset-owner-password -- --email=manager@example.com --sql */
import { randomBytes, scryptSync } from "node:crypto";
import { fileURLToPath } from "node:url";
import { openStore } from "../store.mjs";

const newPassword =
  process.env.NEW_OWNER_PASSWORD ||
  process.argv.find((a) => a.startsWith("--password="))?.slice("--password=".length) ||
  "";

const targetEmail = (
  process.env.RESET_STAFF_EMAIL ||
  process.argv.find((a) => a.startsWith("--email="))?.slice("--email=".length) ||
  ""
).trim();

const sqlOnly = process.argv.includes("--sql");

if (newPassword.length < 12 || newPassword.length > 256) {
  console.error(
    "Provide a new password (12–256 chars) via NEW_OWNER_PASSWORD env var or --password=...",
  );
  process.exit(1);
}

if (sqlOnly) {
  const salt = randomBytes(16).toString("hex");
  const hash = salt + ":" + scryptSync(newPassword, salt, 64).toString("hex");
  const schema = process.env.CRM_DB_SCHEMA || "riskrule_crm";
  const where = targetEmail
    ? `LOWER(email) = LOWER('${targetEmail.replace(/'/g, "''")}')`
    : `role = 'Owner'`;
  console.log(`UPDATE ${schema}.staff SET hash='${hash}', totp_enabled=0, totp_secret='', recovery_codes_hash='[]', active=1 WHERE ${where};`);
  console.log(`DELETE FROM ${schema}.sessions WHERE user_id IN (SELECT id FROM ${schema}.staff WHERE ${where});`);
  console.log(`DELETE FROM ${schema}.auth_rate_limits;`);
  process.exit(0);
}

const location =
  process.env.DATABASE_URL ||
  process.env.CRM_DATABASE_FILE ||
  fileURLToPath(new URL("../data/crm.sqlite", import.meta.url));

const db = await openStore(location, process.env);
try {
  const result = await db.tx(async (q) => {
    const [account] = targetEmail
      ? await q(
          "SELECT id,name,email,role FROM staff WHERE LOWER(email)=LOWER(?) LIMIT 1",
          targetEmail,
        )
      : await q("SELECT id,name,email,role FROM staff WHERE role='Owner' LIMIT 1");
    if (!account) {
      throw new Error(
        targetEmail
          ? `No staff account found for ${targetEmail}.`
          : "No Owner account found in database.",
      );
    }
    const salt = randomBytes(16).toString("hex");
    const hash = salt + ":" + scryptSync(newPassword, salt, 64).toString("hex");
    await q(
      "UPDATE staff SET hash=?,totp_enabled=0,totp_secret='',recovery_codes_hash='[]',active=1 WHERE id=?",
      hash,
      account.id,
    );
    await q("DELETE FROM sessions WHERE user_id=?", account.id);
    await q("DELETE FROM auth_rate_limits");
    return account;
  });
  console.log(
    `${result.role} password reset for ${result.name} (${result.email}). All active sessions and rate-limit locks cleared.`,
  );
} finally {
  await db.close();
}
