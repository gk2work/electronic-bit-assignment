import assert from "node:assert/strict";
import { test } from "node:test";
import { type ContactUpdate } from "./types";
import ExcelJS from "exceljs";
import { parse, headers } from "./workbook";

test("CRM lifecycle, privacy, stale edits and cross-week import", async () => {
  process.env.EB_DB = ":memory:";
  const api = await import("./store");
  const w = "2026-12-14",
    sid = "TEST-1";
  const update = async (action: string, extra: ContactUpdate) =>
    await api.updateContact(w, "Tester", action, { sid, ...extra });
  const profile = async () =>
    (await api.contacts()).find((c) => c.sid === sid)!;
  await assert.rejects(
    async () => await update("create", { name: "Test", mobile: "123" }),
  );
  assert.equal((await api.contacts()).length, 0);
  await update("create", {
    name: "Test",
    mobile: "9876543210",
    email: "demo@example.test",
    nextAction: "Review",
    due: w,
  });
  assert.equal((await profile()).crmMask, "•••• 3210");
  assert.equal((await profile()).consent, "unknown");
  assert.equal((await profile()).phase, "New");
  assert.ok(!JSON.stringify(await profile()).includes("9876543210"));
  await assert.rejects(
    async () => await update("create", { name: "Different" }),
  );
  const old = await profile();
  await update("save", { ...old, phase: "In contact", mentor: "Alex" });
  await assert.rejects(async () => await update("save", old));
  assert.equal((await profile()).mentor, "Alex");
  assert.equal((await profile()).crmMask, "•••• 3210");
  await update("log", { kind: "Meeting", description: "Confidential test" });
  assert.ok(
    (await api.timeline(sid)).some(
      (e) => e.description === "Confidential test",
    ),
  );
  assert.ok(
    !JSON.stringify(await api.workspace(w)).includes("Confidential test"),
  );
  await assert.rejects(
    async () =>
      await update("save", { ...(await profile()), due: "2026-02-30" }),
  );
  const b = new ExcelJS.Workbook(),
    sheet = b.addWorksheet("test");
  sheet.addRow(headers);
  sheet.addRow([
    sid,
    "Name",
    null,
    "Test track",
    "Stage",
    "A",
    "B",
    "Next",
    "Behind",
    "Internal",
  ]);
  const entries = await parse(Buffer.from(await b.xlsx.writeBuffer()));
  for (const week of [w, "2026-12-21"])
    await api.ingest(week, entries, "test", "Tester");
  assert.equal((await api.contacts()).length, 1);
  assert.equal((await profile()).week, "2026-12-21");
  assert.equal((await profile()).progress, "Behind");
  assert.equal((await profile()).phase, "In contact");
  assert.equal((await profile()).mask, "Held");
  assert.equal(
    (await api.timeline(sid)).filter((e) => e.kind === "Weekly progress")
      .length,
    2,
  );
  await update("save", {
    ...(await profile()),
    phase: "Completed",
    nextAction: "",
    due: "",
  });
  assert.equal((await api.workspace(w)).students[0].state, "Behind");
  assert.equal((await api.workspace(w)).students[0].review, "pending");
  assert.equal((await api.workspace(w)).attempts.length, 0);
});
