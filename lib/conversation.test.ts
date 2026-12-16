import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ayushReply,
  scenarios,
  scenarioText,
  silenceStage,
} from "./conversation";
import ExcelJS from "exceljs";
import { headers, parse } from "./workbook";
process.env.EB_DB = ":memory:";
const week = "2026-12-14",
  sid = "TEST-CHAT";
test("every student option is available after sending the founder message", async () => {
  const api = await import("./store");
  const book = new ExcelJS.Workbook(),
    sheet = book.addWorksheet();
  sheet.addRow(headers);
  sheet.addRow([
    sid,
    "Test",
    null,
    "Design",
    "Basics",
    "Gates",
    "Sequential Circuits",
    "Build a FIFO testbench",
    "On Track",
    "Internal context",
  ]);
  await api.ingest(
    week,
    await parse(Buffer.from(await book.xlsx.writeBuffer())),
    "test",
    "Tester",
  );
  const before = await api.workspace(week);
  const get = async () => await api.practice(sid, week);
  const run = async (
    action: string,
    body = "",
    choice = "Custom reply",
    auto = true,
  ) =>
    (
      await api.rehearse(sid, week, {
        action,
        body,
        choice,
        auto,
        last: (await get()).turns.at(-1)?.id || 0,
        rev: 1,
      })
    ).turns;
  const expect: Record<string, RegExp> = {
    "Needs help": /expected output/,
    Understood: /Sequential Circuits/,
    "More time": /When could/,
    "Not interested": /pause/,
    "What’s next?": /FIFO testbench/,
    Completed: /share your work/,
    "Custom reply": /Hi! How/,
  };
  for (const option of scenarios) {
    await run("reset");
    await run("send", (await get()).draft);
    const turns = await run(
      "reply",
      option === "Custom reply" ? "hi" : "",
      option,
    );
    if (option === "No reply") {
      assert.equal(silenceStage(turns), 0);
      for (const stage of [24, 48, 72])
        assert.equal(silenceStage(await run("advance")), stage);
      await assert.rejects(async () => await run("advance"));
      assert.equal(
        (await get()).turns.filter((t) => t.side === "founder").length,
        3,
      );
      assert.equal(silenceStage(await run("reply", "Thanks")), null);
      await assert.rejects(async () => await run("advance"));
    } else if (option === "Stop messages") {
      assert.equal(turns.at(-1)?.side, "student");
      await assert.rejects(async () => await run("send", "test"));
      await assert.rejects(async () => await run("reply", "hello"));
    } else {
      assert.deepEqual(
        turns.map((t) => t.side),
        ["founder", "student", "founder"],
      );
      assert.match(turns[2].body, expect[option]);
    }
  }
  await run("reset");
  await run("send", "Hi");
  const manual = await run(
    "reply",
    "I need help with the FIFO",
    "Custom reply",
    false,
  );
  assert.equal(manual.at(-1)?.side, "student");
  await assert.rejects(async () => await run("reply", "Internal context"));
  assert.equal((await get()).turns.length, manual.length);
  assert.deepEqual(await api.workspace(week), before);
});
test("Ayush uses the actual message, the current topic and prior debugging question", () => {
  const answer = (text: string, previous = "") =>
    ayushReply(text, "Sequential Circuits", "Build a FIFO testbench", previous);
  assert.match(
    answer("What should I do next?").suggestion,
    /Sequential Circuits/,
  );
  assert.match(
    answer("I am stuck on FIFO").suggestion,
    /write followed by a read/,
  );
  const first = answer(scenarioText("Needs help", "Circuits", "testbench"));
  assert.match(
    answer("expected 0 but got 1", first.suggestion).suggestion,
    /clock edge/,
  );
  assert.equal(
    answer("STOP. expected 0 but got 1", first.suggestion).suggestion,
    "",
  );
  assert.equal(answer("I have not finished").label, "Needs support");
});
