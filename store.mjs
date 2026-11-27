import { DatabaseSync, backup } from "node:sqlite";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const migrationsDir = new URL("./migrations/", import.meta.url);
/* Migrations are applied once, in filename order, and recorded in schema_migrations.
   Never edit a migration that has shipped; add a new numbered file instead. */
export const migrations = readdirSync(migrationsDir)
  .filter((file) => /^\d{3}_[a-z0-9_]+\.sql$/.test(file))
  .sort()
  .map((id) => ({
    id,
    statements: readFileSync(new URL(id, migrationsDir), "utf8")
      .split(";")
      .filter((s) => s.trim()),
  }));

async function migrate(q) {
  await q(
    "CREATE TABLE IF NOT EXISTS schema_migrations(id text PRIMARY KEY, applied_at text NOT NULL)",
  );
  const done = new Set((await q("SELECT id FROM schema_migrations")).map((r) => r.id));
  for (const m of migrations) {
    if (done.has(m.id)) continue;
    for (const statement of m.statements) await q(statement);
    await q("INSERT INTO schema_migrations VALUES(?,?)", m.id, new Date().toISOString());
  }
}

const camelKeys = new Map();
const camelKey = (key) => {
  let out = camelKeys.get(key);
  if (out === undefined) {
    out = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    camelKeys.set(key, out);
  }
  return out;
};
/* snake_case columns to camelCase properties; key names are memoised because result sets repeat them. */
const camel = (row) => {
  const out = {};
  for (const key in row) out[camelKey(key)] = row[key];
  return out;
};

export async function openStore(location) {
  if (/^postgres(?:ql)?:\/\//.test(location)) {
    const { Pool } = await import("pg");
    /* Serverless instances each hold their own pool, so keep them small and let idle
       connections go before the platform freezes the instance. */
    const serverless = Boolean(process.env.VERCEL);
    const pool = new Pool({
      connectionString: location,
      max: serverless ? 3 : 8,
      idleTimeoutMillis: serverless ? 5000 : 10000,
      connectionTimeoutMillis: 10000,
      keepAlive: true,
    });
    const db = {
      kind: "postgres",
      async tx(operation, { readOnly = false } = {}) {
        const client = await pool.connect();
        try {
          /* One round trip opens the transaction, takes the write lock and sets the schema.
             Each round trip costs real latency when the database is in another data centre. */
          await client.query(
            (readOnly
              ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
              : "BEGIN; SELECT pg_advisory_xact_lock(794615240)") +
              "; SET LOCAL search_path TO land_crm, pg_catalog",
          );
          const query = async (sql, ...args) => {
            let n = 0;
            return (
              await client.query(
                sql.replace(/\?/g, () => "$" + ++n),
                args,
              )
            ).rows.map(camel);
          };
          const result = await operation(query);
          await client.query("COMMIT");
          return result;
        } catch (e) {
          await client.query("ROLLBACK");
          throw e;
        } finally {
          client.release();
        }
      },
      async ping() {
        await pool.query("SELECT 1");
      },
      backup() {
        throw Error("Use pg_dump or your provider's backups for PostgreSQL.");
      },
      close: () => pool.end(),
    };
    await db.tx(async (q) => {
      await q("CREATE SCHEMA IF NOT EXISTS land_crm");
    });
    await db.tx(migrate);
    return db;
  }
  if (location !== ":memory:")
    mkdirSync(dirname(location), { recursive: true });
  const sqlite = new DatabaseSync(location);
  sqlite.exec(
    "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;",
  );
  let tail = Promise.resolve();
  const db = {
    kind: "sqlite",
    tx(operation, { readOnly = false } = {}) {
      const job = tail.then(async () => {
        sqlite.exec(readOnly ? "BEGIN" : "BEGIN IMMEDIATE");
        try {
          const result = await operation((sql, ...args) =>
            sqlite
              .prepare(sql)
              .all(...args)
              .map(camel),
          );
          sqlite.exec("COMMIT");
          return result;
        } catch (e) {
          sqlite.exec("ROLLBACK");
          throw e;
        }
      });
      tail = job.catch(() => {});
      return job;
    },
    async ping() {
      await db.tx((q) => q("SELECT 1 AS ok"), { readOnly: true });
    },
    /* Consistent online copy of the database; safe while the server is running. */
    backup: (target) => backup(sqlite, target),
    close: () => sqlite.close(),
  };
  await db.tx(migrate);
  return db;
}
