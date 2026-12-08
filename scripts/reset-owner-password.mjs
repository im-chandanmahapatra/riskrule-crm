/* Emergency Owner Password Recovery CLI (RR-302).
   Usage: NEW_OWNER_PASSWORD="your-12+-char-password" node scripts/reset-owner-password.mjs */
import { randomBytes, scryptSync } from "node:crypto";
import { fileURLToPath } from "node:url";
import { openStore } from "../store.mjs";

const newPassword =
  process.env.NEW_OWNER_PASSWORD ||
  process.argv.find((a) => a.startsWith("--password="))?.slice("--password=".length) ||
  "";

if (newPassword.length < 12 || newPassword.length > 256) {
  console.error(
    "Provide a new password (12–256 chars) via NEW_OWNER_PASSWORD env var or --password=...",
  );
  process.exit(1);
}

const location =
  process.env.DATABASE_URL ||
  process.env.CRM_DATABASE_FILE ||
  fileURLToPath(new URL("../data/crm.sqlite", import.meta.url));

const db = await openStore(location);
try {
  const result = await db.tx(async (q) => {
    const [owner] = await q("SELECT id,name,email FROM staff WHERE role='Owner' LIMIT 1");
    if (!owner) throw new Error("No Owner account found in database.");
    const salt = randomBytes(16).toString("hex");
    const hash = salt + ":" + scryptSync(newPassword, salt, 64).toString("hex");
    await q(
      "UPDATE staff SET hash=?,totp_enabled=0,totp_secret='' WHERE id=?",
      hash,
      owner.id,
    );
    await q("DELETE FROM sessions WHERE user_id=?", owner.id);
    await q("DELETE FROM auth_rate_limits");
    return owner;
  });
  console.log(
    `Owner password reset for ${result.name} (${result.email}). All active sessions and rate-limit locks cleared.`,
  );
} finally {
  await db.close();
}
