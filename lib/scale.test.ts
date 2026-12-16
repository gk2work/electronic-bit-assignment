import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { headers, hash, parse } from "./workbook";
import { states } from "./types";
import { mkdirSync, writeFileSync } from "node:fs";

test("1,000 students · Excel to simulation and repeat protection", async () => {
  process.env.EB_DB = ":memory:";
  process.env.EB_INTERVAL = "0";
  const api = await import("./store");
  const book = new ExcelJS.Workbook(),
    sheet = book.addWorksheet("Synthetic");
  sheet.addRow(headers);
  for (let i = 1; i <= 1000; i++) {
    const id = String(i).padStart(4, "0");
    sheet.addRow([
      "TEST-" + id,
      "Learner " + id,
      null,
      ["RTL Design", "Verification", "Physical Design"][i % 3],
      "Foundations",
      "Logic; Timing",
      "Simulation",
      "Write a testbench",
      states[i % 4],
      "Private synthetic note",
    ]);
  }
  const bytes = Buffer.from(await book.xlsx.writeBuffer());
  if (process.env.EB_SAVE_FIXTURE) {
    mkdirSync("data", { recursive: true });
    writeFileSync("data/synthetic-1000.xlsx", bytes);
  }
  const w = "2026-12-14",
    who = "Scale test";
  console.time("Parse and preview");
  const entries = await parse(bytes);
  assert.equal((await api.preview(w, entries)).length, 1000);
  console.timeEnd("Parse and preview");
  console.time("Import");
  assert.equal(await api.ingest(w, entries, hash(bytes), who), 1000);
  console.timeEnd("Import");
  console.time("Workspace");
  const rows = (await api.workspace(w)).students;
  console.timeEnd("Workspace");
  assert.equal(rows.length, 1000);
  assert.equal(rows[999].sid, "TEST-1000");
  assert.equal(rows.filter((r) => r.state === "Stalled").length, 250);
  assert.equal((await api.detail(w, rows[999].id)).history.length, 1);
  const tokens = rows.map((r) => r.token);
  console.time("Approve all");
  await api.review(w, who, tokens, "approve", "");
  console.timeEnd("Approve all");
  assert.equal(
    (await api.workspace(w)).students.filter((r) => !r.exclude.length).length,
    1000,
  );
  console.time("Simulate all");
  for (const t of tokens)
    assert.equal(await api.dispatch(w, who, t), "simulated");
  console.timeEnd("Simulate all");
  assert.equal(await api.ingest(w, entries, hash(bytes), who), 0);
  for (const t of tokens)
    assert.equal(await api.dispatch(w, who, t), "excluded");
  const after = await api.workspace(w);
  assert.equal(after.attempts.length, 1000);
  assert.equal(new Set(after.attempts.map((a) => a.receipt)).size, 1000);
  assert.equal(after.events.length, 4000);
  const targets = (await api.contacts()).map(({ sid, version }) => ({
    sid,
    version,
  }));
  assert.equal(targets.length, 1000);
  await assert.rejects(
    async () =>
      await api.updateContact(w, who, "assign", {
        mentor: "Test mentor",
        targets: [...targets.slice(0, -1), { sid: "invalid", version: 0 }],
      }),
  );
  assert.ok((await api.contacts()).every((r) => !r.mentor));
  await api.updateContact(w, who, "assign", { mentor: "Test mentor", targets });
  assert.equal(
    (await api.contacts()).filter((r) => r.mentor === "Test mentor").length,
    1000,
  );
  assert.equal((await api.workspace(w)).attempts.length, 1000);
});
