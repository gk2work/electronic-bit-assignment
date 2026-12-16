import { hosted, snapshotConnection } from "./snapshots";
import { AsyncLocalStorage } from "node:async_hooks";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { Pool, type PoolClient } from "pg";
import { schema } from "./schema";

export const storage =
  process.env.EB_SYNTHETIC === "1" || process.env.EB_DB === ":memory:"
    ? "sqlite"
    : process.env.EB_STORAGE || "sqlite";
if (!["postgres", "sqlite"].includes(storage))
  throw Error("Invalid EB_STORAGE");
const pg = storage === "postgres";
export const generated = [
  "imports",
  "weekly_snapshots",
  "consent_records",
  "deliveries",
  "delivery_attempts",
  "audit_events",
  "practice_turns",
  "crm_interactions",
  "wa_attempts",
];
export const pgSchema = schema
  .replaceAll("nextAction", '"nextAction"')
  .replace(/PRAGMA .*;/, "")
  .replaceAll(" JSON", " TEXT")
  .replaceAll(" REAL", " DOUBLE PRECISION")
  .replaceAll("at INTEGER", "at DOUBLE PRECISION")
  .replaceAll("due INTEGER", "due DOUBLE PRECISION")
  .replaceAll("updated INTEGER", "updated DOUBLE PRECISION")
  .replace(/(\w+)\(id INTEGER PRIMARY KEY/g, (match, table) =>
    generated.includes(table) ? table + "(id SERIAL PRIMARY KEY" : match,
  );
let local: DatabaseSync | undefined,
  pool: Pool | undefined,
  ready: Promise<void> | undefined;
const context = new AsyncLocalStorage<PoolClient | "sqlite">();
let tail = Promise.resolve();
async function serialized<T>(fn: () => Promise<T>) {
  const prior = tail;
  let release!: () => void;
  tail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prior;
  try {
    return await fn();
  } finally {
    release();
  }
}
function sqlite() {
  if (hosted) return snapshotConnection("crm");
  if (!local) {
    const file = process.env.EB_DB || "data/progress.sqlite";
    mkdirSync(dirname(file), { recursive: true });
    local = new DatabaseSync(file);
    local.exec(schema);
  }
  return local;
}
export function pgPool() {
  if (!pool) {
    const url = new URL(process.env.EB_CRM_URL || "");
    if (!["postgresql:", "postgres:"].includes(url.protocol) || url.search)
      throw Error("Check EB_CRM_URL");
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const compose =
      url.hostname === "crm-db" && process.env.EB_CONTAINER === "1";
    pool = new Pool({
      connectionString: url.toString(),
      ssl: loopback || compose ? false : { rejectUnauthorized: true },
      max: 8,
      allowExitOnIdle: true,
      connectionTimeoutMillis: 5000,
      statement_timeout: 30000,
      idle_in_transaction_session_timeout: 30000,
    });
    pool.on("error", () => console.error("CRM connection closed"));
  }
  return pool;
}
async function connect() {
  const pool = pgPool();
  if (!ready)
    ready = pool
      .query("SELECT 1 FROM wa_outbox LIMIT 0")
      .then(() => {})
      .catch((err) => {
        ready = undefined;
        throw err;
      });
  await ready;
  return pool;
}
export async function atomic<T>(fn: () => Promise<T>): Promise<T> {
  if (context.getStore()) throw Error("Nested transaction");
  if (!pg)
    return serialized(async () => {
      const conn = sqlite();
      conn.exec("BEGIN IMMEDIATE");
      try {
        const value = await context.run("sqlite", fn);
        conn.exec("COMMIT");
        return value;
      } catch (e) {
        conn.exec("ROLLBACK");
        throw e;
      }
    });
  const client = await (await connect()).connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(119783420)");
    const value = await context.run(client, fn);
    await client.query("COMMIT");
    return value;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
function statement(sql: string) {
  let i = 0;
  return sql
    .replaceAll("?", () => "$" + ++i)
    .replace(
      /INSERT OR IGNORE INTO (.*)/,
      "INSERT INTO $1 ON CONFLICT DO NOTHING",
    )
    .replaceAll("nextAction", '"nextAction"')
    .replaceAll("crmPhone", '"crmPhone"')
    .replaceAll("consentSource", '"consentSource"')
    .replaceAll("rev=rev+1", "rev=drafts.rev+1")
    .replaceAll("count=count+1", "count=deliveries.count+1")
    .replaceAll("tries=tries+1", "tries=wa_outbox.tries+1")
    .replace(
      "WHERE state!='complete' AND at<",
      "WHERE schedule_runs.state!='complete' AND schedule_runs.at<",
    )
    .replace(/json_extract\(data,'\$\.(\w+)'\)/g, "(data::jsonb->>'$1')")
    .replace(
      "strftime('%Y-%m-%dT%H:%M:%S',a.at,'unixepoch','+330 minutes')",
      `to_char(to_timestamp(a.at) AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD"T"HH24:MI:SS')`,
    );
}
type Row = Record<string, SQLInputValue>;
async function query(sql: string, args: SQLInputValue[], write = false) {
  const tx = context.getStore();
  if (!pg) {
    const execute = async () => {
      const stmt = sqlite().prepare(sql);
      if (write) return { ...stmt.run(...args), rows: [] as Row[] };
      return {
        rows: stmt.all(...args) as Row[],
        changes: 0,
        lastInsertRowid: 0,
      };
    };
    return tx ? execute() : serialized(execute);
  }
  const conn = tx && tx !== "sqlite" ? tx : await connect();
  const table = sql.match(/^INSERT INTO (\w+)/)?.[1];
  const returning = write && table && generated.includes(table);
  const result = await conn.query(
    statement(sql) + (returning ? " RETURNING id" : ""),
    args,
  );
  return {
    rows: result.rows as Row[],
    changes: result.rowCount || 0,
    lastInsertRowid: Number(result.rows[0]?.id || 0),
  };
}
export async function all<T>(
  sql: string,
  ...args: SQLInputValue[]
): Promise<T[]> {
  return (await query(sql, args)).rows as T[];
}
export async function run(sql: string, ...args: SQLInputValue[]) {
  return query(sql, args, true);
}
export const db = {
  prepare: (sql: string) => ({
    get: async (...args: SQLInputValue[]) =>
      (await query(sql, args)).rows[0] as Row | undefined,
  }),
  exec: async (sql: string) => {
    if (pg) await (await connect()).query(sql);
    else sqlite().exec(sql);
  },
};
