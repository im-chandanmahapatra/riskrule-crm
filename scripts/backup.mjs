/* Usage: node scripts/backup.mjs [--dir backups] [--keep 14]
   Reads CRM_DATABASE_FILE (default data/crm.sqlite). PostgreSQL deployments use the provider's backups. */
import { fileURLToPath } from "node:url";
import { backupDatabase } from "../lib/backup.mjs";

const arg = (name, fallback) => {
  const at = process.argv.indexOf("--" + name);
  return at > 0 ? process.argv[at + 1] : fallback;
};
if (/^postgres/.test(process.env.DATABASE_URL || "")) {
  console.error("DATABASE_URL points at PostgreSQL. Use pg_dump or your provider's managed backups.");
  process.exit(2);
}
const source =
  process.env.CRM_DATABASE_FILE || fileURLToPath(new URL("../data/crm.sqlite", import.meta.url));
try {
  const { file, removed } = await backupDatabase(
    source,
    arg("dir", fileURLToPath(new URL("../backups", import.meta.url))),
    { keep: Number(arg("keep", 14)) },
  );
  console.log("Backup written to " + file + (removed.length ? " (removed " + removed.length + " old)" : ""));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
