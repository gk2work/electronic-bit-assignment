import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { Socket } from "node:net";
import { parse, hash, message, mobile, headers, type Entry } from "./workbook";
import ExcelJS from "exceljs";
process.env.EB_DB = ":memory:";
process.env.EB_INTERVAL = "0";
let api: typeof import("./store");
const w = "2026-12-14",
  next = "2026-12-21";
const original = Socket.prototype.connect;
before(async () => {
  Socket.prototype.connect = () => {
    throw Error("Network disabled");
  };
  api = await import("./store");
});
after(() => {
  Socket.prototype.connect = original;
});
async function workbook(rows: unknown[][], duplicate = false) {
  const b = new ExcelJS.Workbook();
  for (let i = 0; i < (duplicate ? 2 : 1); i++) {
    const s = b.addWorksheet("Sheet" + i);
    s.addRow(headers);
    s.addRow([]);
    s.addRows(rows);
  }
  return parse(Buffer.from(await b.xlsx.writeBuffer()));
}
const file = readdirSync(".").find((f) =>
  f.endsWith("ElectronicBit - Student Progress Sample Template.xlsx"),
);
test("actual workbook and full review lifecycle", { skip: !file }, async () => {
  const raw = readFileSync(file!),
    entries = await parse(raw);
  assert.equal(entries.length, 5);
  assert.deepEqual(
    entries.map((x) => [x.p.state, x.p.done?.length, x.p.pending?.length]),
    [
      ["On Track", 2, 2],
      ["Behind", 1, 1],
      ["Ahead", 2, 1],
      ["Stalled", 2, 1],
      ["On Track", 2, 1],
    ],
  );
  assert.equal(entries.filter((x) => x.p.phone).length, 4);
  assert.equal(entries[0].p.error, "Invalid phone length");
  entries.forEach(({ p }, i) => {
    const body = message(p);
    for (const word of [
      ["FIFO", "testbench"],
      ["Data Types & Interfaces", "clocking block"],
      ["synthesis", "timing report"],
      ["testbench", "debugging"],
      ["constrained-random stimulus generator"],
    ][i])
      assert.ok(body.includes(word));
    assert.ok(!body.includes(p.notes));
  });
  assert.equal(await api.ingest(w, entries, hash(raw), "Test"), 5);
  const state = async () => await api.workspace(w);
  assert.equal(
    (await state()).students.filter((r) => r.consent === "unknown").length,
    5,
  );
  for (const { p } of entries) {
    assert.ok(!JSON.stringify(await state()).includes(p.notes));
    if (p.phone) assert.ok(!JSON.stringify(await state()).includes(p.phone));
  }
  const student = async () => (await state()).students[3];
  const update = async (action: string, value = "") =>
    await api.review(w, "Test", [(await student()).token], action, value);
  const old = (await student()).token;
  await update("approve");
  await update("edit", "Updated");
  assert.equal(await api.dispatch(w, "Test", old), "excluded");
  assert.equal((await student()).review, "pending");
  await update("approve");
  await update("opted_out", "source");
  assert.equal(
    await api.dispatch(w, "Test", (await student()).token),
    "excluded",
  );
  await update("unknown", "source");
  const results = await Promise.all(
    Array.from({ length: 4 }, async () =>
      api.dispatch(w, "Test", (await student()).token),
    ),
  );
  assert.equal(results.filter((x) => x === "simulated").length, 1);
  assert.equal(await api.ingest(w, entries, hash(raw), "Test"), 0);
  assert.equal((await student()).body, "Updated");
  assert.equal((await state()).attempts.length, 1);
  entries[3].p.step = "New guidance";
  assert.equal(await api.ingest(w, entries, "changed", "Test"), 1);
  assert.equal((await student()).review, "pending");
  await update("approve");
  assert.equal(
    await api.dispatch(w, "Test", (await student()).token),
    "excluded",
  );
  assert.equal((await state()).attempts[0].body, "Updated");
  await api.ingest(next, entries, "rollover", "Test");
  assert.equal((await api.workspace(next)).students[3].delivery, "unsent");
  assert.equal((await api.detail(w, (await student()).id)).history.length, 2);
  await update("task", "Debug");
  await update("resolve");
  assert.equal((await student()).resolved, 1);
});
for (const bad of [
  "=SUM(1,2)",
  "=123+4",
  "=[other.xlsx]A2",
  "=９８７６５４３２１０",
  "9876543210.0",
  9876543210.5,
  "+9876543210",
  null,
])
  test("reject " + bad, () => assert.equal(mobile(bad).phone, null));
test("conflicting cache", () =>
  assert.equal(
    mobile("=9876543210", 9876543211).error,
    "Conflicting phone cache",
  ));
test("source validation", async () => {
  await assert.rejects(workbook([["x"], ["x", "different"]]));
  await assert.rejects(workbook([["x"]], true));
  await assert.rejects(workbook([[null, "Anon"]]));
  assert.throws(() => api.validate("2026-12-15"));
  const rows = await workbook([
    ["a", null, 9876543210, null, null, "", "A & B; C", null, "???"],
    [
      "b",
      "Test",
      "+919876543210",
      null,
      null,
      "none",
      "0",
      null,
      " on   track ",
    ],
  ]);
  assert.equal(rows[0].row, 3);
  assert.equal(rows[0].p.done, null);
  assert.deepEqual(rows[1].p.done, []);
  assert.deepEqual(rows[0].p.pending, ["A & B", "C"]);
  assert.equal(rows[0].p.state, "Needs review");
  assert.equal(rows[1].p.state, "On Track");
  assert.ok(message(rows[0].p).startsWith("Hello!"));
  assert.ok(rows[0].p.issues.includes("Mentor guidance needed"));
  assert.ok(
    (await api.preview(next, rows)).every((r) =>
      r.issues.includes("Shared number"),
    ),
  );
});
test("provider failures, delay, retry cap and ambiguous submission", async () => {
  const week = "2027-01-04";
  await api.ingest(
    week,
    await workbook([["1"], ["2"], ["3"], ["4"]]),
    "test",
    "Test",
  );
  const tokens = (await api.workspace(week)).students.map((r) => r.token);
  await api.review(week, "Test", tokens, "approve", "");
  assert.equal(
    await api.dispatch(week, "Test", tokens[0], async () => ({
      state: "transient",
      delay: 60,
    })),
    "retry",
  );
  assert.equal(await api.dispatch(week, "Test", tokens[0]), "excluded");
  assert.equal(
    await api.dispatch(week, "Test", tokens[1], async () => ({
      state: "permanent",
    })),
    "permanent",
  );
  assert.equal(
    await api.dispatch(week, "Test", tokens[2], async () => {
      throw Error("timeout");
    }),
    "reconcile",
  );
  process.env.EB_BACKOFF = "0";
  for (const expected of ["retry", "retry", "exhausted", "excluded"])
    assert.equal(
      await api.dispatch(week, "Test", tokens[3], async () => ({
        state: "transient",
      })),
      expected,
    );
});
