import { DatabaseSync } from "node:sqlite";
import { pgPool, pgSchema, generated } from "./database";
import { schema } from "./schema";

async function main() {
  if (!process.env.EB_CRM_URL) throw Error("Set EB_CRM_URL");
  const path = process.argv[2];
  const sqlite = path ? new DatabaseSync(path, { readOnly: true }) : null;
  const pool = pgPool(),
    client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(119783420)");
    await client.query(pgSchema);
    if (sqlite) {
      sqlite.exec("BEGIN");
      const existing = new Set(
        sqlite
          .prepare("SELECT name FROM sqlite_master WHERE type='table'")
          .all()
          .map((r) => r.name),
      );
      if (!existing.has("weekly_snapshots") || !existing.has("students"))
        throw Error("Invalid source");
      for (const [, table] of schema.matchAll(
        /CREATE TABLE IF NOT EXISTS (\w+)/g,
      )) {
        if (
          (await client.query("SELECT 1 FROM " + table + " LIMIT 1")).rowCount
        )
          throw Error("Destination must be empty");
        if (!existing.has(table)) continue;
        const cols = sqlite
          .prepare("PRAGMA table_info(" + table + ")")
          .all()
          .map((c) => String(c.name));
        if (cols.some((c) => !/^\w+$/.test(c)))
          throw Error("Unexpected column");
        let count = 0;
        for (const row of sqlite.prepare("SELECT * FROM " + table).iterate()) {
          await client.query(
            "INSERT INTO " +
              table +
              " (" +
              cols.map((c) => '"' + c + '"').join(",") +
              ") VALUES (" +
              cols.map((_, i) => "$" + (i + 1)).join(",") +
              ")",
            cols.map((c) => row[c]),
          );
          count++;
        }
        if (generated.includes(table) && count)
          await client.query(
            "SELECT setval(pg_get_serial_sequence('" +
              table +
              "','id'),max(id)) FROM " +
              table,
          );
        if (
          Number(
            (await client.query("SELECT count(*) FROM " + table)).rows[0].count,
          ) !== count
        )
          throw Error("Count mismatch");
        console.log(table, count);
      }
    }
    await client.query("COMMIT");
    console.log("CRM schema ready");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    sqlite?.close();
    await pool.end();
  }
}
main().catch((e) => {
  console.error(
    "Migration failed.",
    e.code || "Check source, permissions and empty destination.",
  );
  process.exitCode = 1;
});
