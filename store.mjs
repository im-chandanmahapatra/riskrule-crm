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

export function validateDbConfig(env = process.env) {
  const schema = env.CRM_DB_SCHEMA || "riskrule_crm";
  if (!/^[a-z_][a-z0-9_]*$/.test(schema))
    throw Error("Invalid CRM_DB_SCHEMA identifier.");
  const url = String(env.DATABASE_URL || "").trim();
  const isPg = /^postgres(?:ql)?:\/\//.test(url);
  if (url && !isPg)
    throw Error("DATABASE_URL must be a postgres:// or postgresql:// connection string.");
  const supabaseUrl = String(env.SUPABASE_URL || "").trim();
  if (supabaseUrl && !/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$/i.test(supabaseUrl))
    throw Error("SUPABASE_URL must be a valid https://<project>.supabase.co URL.");
  if (supabaseUrl && !env.SUPABASE_SECRET_KEY)
    throw Error("SUPABASE_SECRET_KEY is required when SUPABASE_URL is configured.");
  const coreDbUrl = String(env.RISKRULE_CORE_DATABASE_URL || "").trim();
  if (coreDbUrl && !/^postgres(?:ql)?:\/\//.test(coreDbUrl))
    throw Error("RISKRULE_CORE_DATABASE_URL must be a postgres:// or postgresql:// connection string.");
  return {
    kind: isPg ? "postgres" : "sqlite",
    schema,
    hasDatabaseUrl: isPg,
    hasSupabaseStorage: Boolean(supabaseUrl && env.SUPABASE_SECRET_KEY),
    hasCompanyCoreDb: Boolean(coreDbUrl),
  };
}

export async function openStore(location, env = process.env) {
  if (/^postgres(?:ql)?:\/\//.test(location)) {
    const schema = env.CRM_DB_SCHEMA || "riskrule_crm";
    if (!/^[a-z_][a-z0-9_]*$/.test(schema))
      throw Error("Invalid CRM_DB_SCHEMA identifier.");
    const { Pool } = await import("pg");
    /* Serverless instances each hold their own pool, so keep them small and let idle
       connections go before the platform freezes the instance. */
    const serverless = Boolean(env.VERCEL);
    const isSupabaseHost = /\.supabase\.(co|com)/i.test(location);
    const sslDisabled = /sslmode=disable/i.test(location);
    const pool = new Pool({
      connectionString: location,
      max: serverless ? 3 : 8,
      idleTimeoutMillis: serverless ? 5000 : 10000,
      connectionTimeoutMillis: 10000,
      statement_timeout: 15000,
      keepAlive: true,
      ...(isSupabaseHost && !sslDisabled
        ? { ssl: { rejectUnauthorized: env.CRM_PG_REJECT_UNAUTHORIZED !== "0" } }
        : {}),
    });
    const db = {
      kind: "postgres",
      schema,
      async tx(operation, { readOnly = false, actor = null } = {}) {
        const client = await pool.connect();
        try {
          /* One round trip opens the transaction, takes the write lock, sets statement timeout,
             and binds the private schema. Each round trip costs real latency across regions. */
          await client.query(
            (readOnly
              ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
              : "BEGIN; SELECT pg_advisory_xact_lock(794615240)") +
              "; SET LOCAL statement_timeout = 15000; SET LOCAL search_path TO " +
              schema +
              ", pg_catalog",
          );
          if (actor && actor.id) {
            await client.query(
              "SELECT set_config('app.current_user_id', $1, true), set_config('app.current_user_role', $2, true)",
              [String(actor.id), String(actor.role || "")],
            );
          }
          // Queue concurrent queries on the single transaction client cleanly without pg deprecation warnings.
          let qChain = Promise.resolve();
          const query = (sql, ...args) => {
            const run = qChain.then(async () => {
              let n = 0;
              return (
                await client.query(
                  sql.replace(/\?/g, () => "$" + ++n),
                  args,
                )
              ).rows.map(camel);
            });
            qChain = run.catch(() => {});
            return run;
          };
          // Bind only identities obtained by the server's authenticated session lookup.
          query.setActor = async (identity) => {
            if (!identity?.id || !['Owner','Manager','HR','Employee'].includes(identity.role))
              throw Error('Invalid database actor.');
            await client.query("SELECT set_config('app.current_user_id', $1, true), set_config('app.current_user_role', $2, true)", [String(identity.id), identity.role]);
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
      async health() {
        const began = Date.now();
        await pool.query("SELECT 1");
        return { ok: true, kind: "postgres", schema, latencyMs: Date.now() - began };
      },
      backup() {
        throw Error("Use pg_dump or your provider's backups for PostgreSQL.");
      },
      close: () => pool.end(),
    };
    // Production schema changes require an explicit migration deployment step.
    const autoMigrate = env.CRM_AUTO_MIGRATE === '1' || (env.CRM_AUTO_MIGRATE !== '0' && env.NODE_ENV !== 'production' && !env.VERCEL);
    if (autoMigrate) await db.tx(async (q) => {
      await q("CREATE SCHEMA IF NOT EXISTS " + schema);
    });
    if (autoMigrate) await db.tx(migrate);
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
    schema: "main",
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
    async health() {
      const began = Date.now();
      await db.tx((q) => q("SELECT 1 AS ok"), { readOnly: true });
      return { ok: true, kind: "sqlite", schema: "main", latencyMs: Date.now() - began };
    },
    /* Consistent online copy of the database; safe while the server is running. */
    backup: (target) => backup(sqlite, target),
    close: () => sqlite.close(),
  };
  await db.tx(migrate);
  return db;
}
