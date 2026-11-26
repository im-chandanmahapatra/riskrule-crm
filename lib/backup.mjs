import { DatabaseSync, backup } from "node:sqlite";
import { mkdirSync, readdirSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";

const discard = (file) => {
  for (const suffix of ["", "-wal", "-shm"]) rmSync(file + suffix, { force: true });
};
const stamp = (date) => date.toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");

/* Writes a consistent copy of a SQLite database (safe while the server is running), verifies it,
   and deletes the oldest backups beyond `keep`. Returns { file, removed }. */
export async function backupDatabase(source, directory, { keep = 14, now = new Date() } = {}) {
  if (!existsSync(source)) throw Error("Database file not found: " + source);
  if (!Number.isInteger(keep) || keep < 1) throw Error("keep must be a whole number of at least 1.");
  mkdirSync(directory, { recursive: true });
  const file = join(directory, "crm-" + stamp(now) + ".sqlite");
  const live = new DatabaseSync(source, { readOnly: true });
  try {
    await backup(live, file);
  } finally {
    live.close();
  }
  // Leave the copy as one self-contained file: WAL mode would add -wal/-shm sidecars next to it.
  const copy = new DatabaseSync(file);
  try {
    copy.exec("PRAGMA journal_mode=DELETE");
    const [{ integrity_check: verdict }] = copy.prepare("PRAGMA integrity_check").all();
    if (verdict !== "ok") {
      discard(file);
      throw Error("Backup failed its integrity check: " + verdict);
    }
  } finally {
    copy.close();
  }
  const existing = readdirSync(directory)
    .filter((name) => /^crm-\d{8}-\d{6}\.sqlite$/.test(name))
    .sort();
  const removed = existing.slice(0, Math.max(0, existing.length - keep));
  for (const name of removed) discard(join(directory, name));
  return { file, removed };
}
