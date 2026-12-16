// Example relationships belong exclusively to the isolated synthetic workbook.
import { scenarios, scenarioText } from "./conversation";
import { istToday, shift, stages } from "./types";
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync("data/scale-check.sqlite");
const students = db.prepare("SELECT sid FROM students ORDER BY sid").all();
const owners = ["Mentor", "Priya", "Arjun", "Meera", ""];
const actions = [
  "Check the latest testbench output",
  "Discuss the next lab",
  "Review timing constraints",
  "Plan a practice session",
];
const today = istToday();
if (
  students.length === 1000 &&
  students.every((s, i) => s.sid === "TEST-" + String(i + 1).padStart(4, "0"))
) {
  const insert = db.prepare(
    "INSERT OR IGNORE INTO crm_profiles(sid,mentor,phase,priority,tag,due,nextAction,version,updated) VALUES(?,?,?,?,?,?,?,1,?)",
  );
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const [i, r] of students.entries()) {
      const n = (i * 37) % 100;
      const phase = stages[n < 18 ? 0 : n < 42 ? 1 : n < 88 ? 2 : 3];
      const due = n >= 18 && n < 88 && i % 3 === 0;
      insert.run(
        r.sid,
        owners[i % 5],
        phase,
        i % 23 === 0 ? "Urgent" : i % 7 === 0 ? "High" : "Normal",
        "Cohort " + (1 + (i % 8)),
        due ? shift(today, (i % 17) - 3) : "",
        due ? actions[i % 4] : "",
        new Date().toISOString(),
      );
    }
    const addTurn = db.prepare(
      "INSERT INTO practice_turns(sid,week,side,body,at) VALUES(?,?,?,?,?)",
    );
    const week = "2026-12-14";
    for (const [n, choice] of scenarios.entries()) {
      const sid = students[n].sid;
      if (
        db
          .prepare("SELECT 1 FROM practice_turns WHERE sid=? AND week=?")
          .get(sid, week)
      )
        continue;
      const draft = db
        .prepare(
          "SELECT body FROM drafts JOIN weekly_snapshots USING(id) WHERE week=? AND sid=?",
        )
        .get(week, sid);
      if (!draft) continue;
      const start = Date.now() - (n + 1) * 300000;
      addTurn.run(
        sid,
        week,
        "founder",
        draft.body,
        new Date(start).toISOString(),
      );
      addTurn.run(
        sid,
        week,
        choice === "No reply" ? "system" : "student",
        choice === "Custom reply"
          ? "Hi Ayush!"
          : scenarioText(choice, "Simulation", "Write a testbench"),
        new Date(start + 60000).toISOString(),
      );
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
db.close();
