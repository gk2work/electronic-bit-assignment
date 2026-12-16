import { Client } from "pg";
import { headers, hash, mobile, normalize, type Entry } from "./workbook";
import { validate, ingest, run, atomic, db } from "./store";
import { shift } from "./types";
const extra = [
  "week_start",
  "consent_state",
  "consent_source",
  "consent_at",
  "phone_verified",
];
export const fields = [...headers, ...extra];
export type External = Entry & {
  consent: string;
  evidence: string;
  at: string;
  verified: boolean;
};
export type Batch = { origin: string; digest: string; entries: External[] };
type Row = Record<string, unknown>;
function mapping() {
  const map = JSON.parse(process.env.EB_FIELD_MAP || "{}");
  return Object.fromEntries(fields.map((k) => [k, map[k] || k]));
}
export function convert(w: string, raw: Row[], origin: string): Batch {
  validate(w);
  if (!Array.isArray(raw) || !raw.length || raw.length > 10000)
    throw Error("Expected 1–10,000 source records.");
  const map = mapping(),
    seen = new Set<string>();
  const entries = raw.map((record, i) => {
    const get = (k: string) => record[map[k]];
    if (
      !fields.every((k) => Object.hasOwn(record, map[k])) ||
      String(get("week_start")) !== w
    )
      throw Error("Missing source column or incorrect reporting week.");
    const values = headers.map((k) => {
      const v = get(k);
      if (v == null) return "";
      if (typeof v !== "string" && !Number.isSafeInteger(v))
        throw Error("Expected text or integer.");
      return String(v).trim();
    });
    const key = values[0];
    if (!key || seen.has(key)) throw Error("Missing or duplicate source ID.");
    seen.add(key);
    const value = get("whatsapp_number");
    const { phone, error } = values[2].startsWith("=")
      ? { phone: null, error: "Formula in external data" }
      : mobile(value);
    const p = normalize(values, i + 1, phone, error, value);
    return {
      p,
      row: i + 1,
      consent: String(get("consent_state") || "unknown"),
      evidence: String(get("consent_source") || "").trim(),
      at: String(get("consent_at") || ""),
      verified: get("phone_verified") === true,
    };
  });
  return { origin, digest: hash(JSON.stringify(entries)), entries };
}
function identifier(k: string) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(k))
    throw Error("Invalid source identifier.");
  return '"' + k + '"';
}
async function postgres(w: string) {
  const uri = new URL(process.env.EB_DATABASE_URL || "");
  if (!["postgresql:", "postgres:"].includes(uri.protocol) || uri.search)
    throw Error("Use a PostgreSQL URL without query parameters.");
  const view = (process.env.EB_VIEW || "public.weekly_progress")
    .split(".")
    .map(identifier)
    .join(".");
  const map = mapping();
  const select = fields
    .map(
      (k) =>
        identifier(map[k]) +
        (k === "week_start" ? "::text AS " + identifier(map[k]) : ""),
    )
    .join(",");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(uri.hostname);
  const client = new Client({
    connectionString: uri.toString(),
    ssl: local ? false : { rejectUnauthorized: true },
    connectionTimeoutMillis: 5000,
    statement_timeout: 12000,
  });
  try {
    await client.connect();
    await client.query("BEGIN READ ONLY");
    const res = await client.query(
      "SELECT " +
        select +
        " FROM " +
        view +
        " WHERE " +
        identifier(map.week_start) +
        "=$1 ORDER BY " +
        identifier(map.student_id) +
        " LIMIT 10001",
      [w],
    );
    await client.query("COMMIT");
    return res.rows;
  } finally {
    await client.end();
  }
}
async function rest(w: string) {
  const url = new URL(process.env.EB_API_URL || "");
  if (url.protocol !== "https:" || !process.env.EB_API_TOKEN)
    throw Error("HTTPS endpoint and bearer token required.");
  url.searchParams.set("week_start", w);
  const rows: Row[] = [];
  for (let page = 0; page < 100; page++) {
    const res = await fetch(url, {
      headers: { Authorization: "Bearer " + process.env.EB_API_TOKEN },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw Error("Source unavailable.");
    const json = await res.json();
    if (!Array.isArray(json.rows) || json.rows.length + rows.length > 10000)
      throw Error("Invalid source response.");
    rows.push(...json.rows);
    if (!json.next_cursor) return rows;
    url.searchParams.set("cursor", String(json.next_cursor));
  }
  throw Error("Too many pages.");
}
export function originKey() {
  const env = process.env;
  return hash(
    JSON.stringify([
      env.EB_SOURCE,
      env.EB_SOURCE_ID,
      env.EB_VIEW,
      env.EB_API_URL,
      env.EB_FIELD_MAP,
      env.EB_DATABASE_URL?.split("@").at(-1),
    ]),
  );
}
export async function readSource(w: string) {
  validate(w);
  const source = process.env.EB_SOURCE;
  if (
    process.env.EB_SYNTHETIC === "1" ||
    !["postgres", "rest"].includes(source || "") ||
    !process.env.EB_SOURCE_ID
  )
    throw Error(
      "Configure EB_SOURCE and EB_SOURCE_ID on the primary workspace.",
    );
  try {
    return convert(
      w,
      source === "postgres" ? await postgres(w) : await rest(w),
      originKey(),
    );
  } catch {
    throw Error(
      "Source unavailable or invalid. Check connection, read permissions, week, field map, unique IDs and consent columns.",
    );
  }
}
export async function sync(w: string, batch: Batch, actor: string) {
  return await ingest(w, batch.entries, batch.digest, actor, batch.origin);
}
export function dueWeek(now = new Date()) {
  const ist = new Date(now.getTime() + 19800000);
  const monday = shift(
    ist.toISOString().slice(0, 10),
    -((ist.getUTCDay() + 6) % 7),
  );
  const hour = Number(process.env.EB_SCHEDULE_HOUR || 9);
  if (
    !Number.isInteger(hour) ||
    hour < 0 ||
    hour > 23 ||
    (ist.getUTCDay() === 1 && ist.getUTCHours() < hour)
  )
    return null;
  return shift(monday, -7);
}
export async function scheduled(now = new Date(), load = readSource) {
  const week = dueWeek(now);
  if (
    !week ||
    process.env.EB_AUTO_SYNC !== "1" ||
    process.env.EB_SYNTHETIC === "1"
  )
    return;
  const claimed = await atomic(
    async () =>
      (
        await run(
          "INSERT INTO schedule_runs VALUES(?,'running',?) ON CONFLICT(week) DO UPDATE SET state='running',at=excluded.at WHERE state!='complete' AND at<?",
          week,
          now.getTime(),
          now.getTime() - 900000,
        )
      ).changes,
  );
  if (!claimed) return;
  try {
    await sync(week, await load(week), "Weekly scheduler");
    await run("UPDATE schedule_runs SET state='complete' WHERE week=?", week);
  } catch {
    await run("UPDATE schedule_runs SET state='failed' WHERE week=?", week);
  }
}
export async function lastRun() {
  return (
    (await db
      .prepare("SELECT * FROM schedule_runs ORDER BY week DESC LIMIT 1")
      .get()) || null
  );
}
