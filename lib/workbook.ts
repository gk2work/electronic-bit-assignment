import ExcelJS from "exceljs";
import Zip from "adm-zip";
import { createHash } from "node:crypto";
import { states, type Progress } from "./types";
export const headers =
  "student_id student_name whatsapp_number track_or_role roadmap_stage completed_modules_this_week pending_modules_this_week next_roadmap_step progress_status notes_for_mentor".split(
    " ",
  );
export type Source = Progress & {
  notes: string;
  phone: string | null;
  fingerprint: string;
};
export type Entry = { row: number; p: Source };
export function hash(raw: Buffer | string) {
  return createHash("sha256").update(raw).digest("hex");
}
export function mobile(value: unknown, cache?: unknown) {
  let digits = "";
  if (typeof value === "string" && value.startsWith("=")) {
    if (!/^=[0-9]+$/.test(value))
      return { phone: null, error: "Unsafe phone formula" };
    digits = value.slice(1);
    if (cache != null && String(cache) !== digits)
      return { phone: null, error: "Conflicting phone cache" };
  } else if (typeof value === "string" || Number.isSafeInteger(value)) {
    digits = String(value).trim();
  } else return { phone: null, error: "Missing or ambiguous phone" };
  const match = digits.match(/^(?:\+?91)?([6-9][0-9]{9})$/);
  return match
    ? { phone: "+91" + match[1], error: null }
    : {
        phone: null,
        error: [10, 12].includes(digits.replace(/^\+/, "").length)
          ? "Invalid mobile"
          : "Invalid phone length",
      };
}
function modules(s: string) {
  if (/^(none|0|none this week)$/i.test(s)) return [];
  const a = s
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean);
  return a.length ? a : null;
}
export async function parse(raw: Buffer) {
  const wb = new ExcelJS.Workbook();
  try {
    if (
      raw.length > 5000000 ||
      new Zip(raw).getEntries().reduce((s, i) => s + i.header.size, 0) >
        25000000
    )
      throw Error();
    await wb.xlsx.load(raw as never);
  } catch {
    throw Error("Choose a readable XLSX under 5 MB.");
  }
  const matches: { sheet: ExcelJS.Worksheet; start: number; cols: number[] }[] =
    [];
  for (const sheet of wb.worksheets) {
    if (sheet.rowCount * sheet.columnCount > 500000)
      throw Error("Sheet too large.");
    sheet.eachRow((line, start) => {
      const keys = new Map<string, number[]>();
      line.eachCell((c, i) => {
        const k = c.text.trim();
        keys.set(k, [...(keys.get(k) || []), i]);
      });
      if (headers.every((k) => keys.has(k))) {
        if (headers.some((k) => keys.get(k)!.length !== 1))
          throw Error("Repeated header on row " + start);
        matches.push({
          sheet,
          start,
          cols: headers.map((k) => keys.get(k)![0]),
        });
      }
    });
  }
  if (matches.length !== 1)
    throw Error(
      "Expected exactly one sheet and header row matching all ten columns.",
    );
  const { sheet, start, cols } = matches[0],
    entries = new Map<string, Entry>();
  sheet.eachRow((line, row) => {
    if (row <= start) return;
    const cells = cols.map((i) => line.getCell(i));
    const fields = cells.map((c, i) => {
      if (
        i !== 2 &&
        [
          ExcelJS.ValueType.Formula,
          ExcelJS.ValueType.Error,
          ExcelJS.ValueType.Hyperlink,
        ].includes(c.type)
      )
        throw Error(
          "Row " + row + " has a formula, reference or error in " + headers[i],
        );
      return c.text.trim();
    });
    if (!fields.some(Boolean) && !cells[2].formula) return;
    const cell = cells[2];
    const value =
      cell.type === ExcelJS.ValueType.Formula ? "=" + cell.formula : cell.value;
    const { phone, error } = mobile(value, cell.result);
    const p = normalize(fields, row, phone, error, value);
    const sid = p.sid;
    const prior = entries.get(sid);
    if (prior && prior.p.fingerprint !== p.fingerprint)
      throw Error(
        "Conflicting student ID on rows " + prior.row + " and " + row,
      );
    if (!prior) entries.set(sid, { row, p });
  });
  if (!entries.size) throw Error("No student rows found.");
  return [...entries.values()];
}
export function message(p: Source) {
  const tone: Record<string, string> = {
    Ahead: "You're ahead! Ready for the next challenge?",
    "On Track": "You're on track. Keep that steady pace.",
    Behind: "Take it one small step at a time.",
    Stalled: "It's okay to get stuck. Let's work through it together.",
    "Needs review": "Please check your progress with your mentor.",
  };
  const parts = [
    (p.name ? "Hi " + p.name.split(/\s+/)[0] + "!" : "Hello!") +
      (p.role ? " Your weekly " + p.role + " update." : ""),
  ];
  if (p.done)
    parts.push(
      p.done.length
        ? "You completed " + p.done.join(" and ") + " this week."
        : "No modules were completed this week.",
    );
  parts.push(tone[p.state]);
  const focus = p.pending?.[0];
  if (p.state === "Stalled" && /testbench/i.test(p.notes)) {
    if (focus)
      parts.push(
        "For " +
          focus +
          ", try one " +
          (/adder/i.test(p.step) ? "adder " : "") +
          "test case first.",
      );
    parts.push(
      "Which input gives an unexpected output in your testbench? Share the expected and actual values for debugging help.",
    );
  } else {
    if (focus) parts.push("Start with one example from " + focus + ".");
    if (/clocking block/i.test(p.notes))
      parts.push(
        "For help with clocking blocks, share one signal and when you sample it.",
      );
    if (p.state === "Stalled")
      parts.push("Which part of the task would you like help with first?");
  }
  parts.push(
    p.step
      ? "Next roadmap step — " + p.step.replace(/\.+$/, "") + "."
      : "Ask your mentor for the next roadmap step.",
  );
  return parts.join("\n\n");
}

export function normalize(
  fields: string[],
  row: number,
  phone: string | null,
  error: string | null,
  value: unknown,
): Source {
  const [sid, name, , role, stage, a, b, step, status, notes] = fields;
  if (!sid) throw Error("Missing student ID on row " + row);
  const done = modules(a),
    pending = modules(b);
  const state =
    states.find(
      (s) => s.toLowerCase() === status.replace(/\s+/g, " ").toLowerCase(),
    ) || "Needs review";
  const issues = [
    error,
    !name && "Missing name",
    !role && "Missing role",
    !step && "Mentor guidance needed",
    state === "Needs review" && "Mentor decision needed",
    state === "Stalled" && "Mentor follow-up",
    !done && "Completed unknown",
    !pending && "Pending unknown",
    done?.some((m) =>
      pending?.some((n) => m.toLowerCase() === n.toLowerCase()),
    ) && "Same module completed and pending",
  ].filter(Boolean) as string[];
  const p = {
    sid,
    name,
    phone,
    role,
    stage,
    done,
    pending,
    step,
    status,
    state,
    notes,
    issues,
    error,
    fingerprint: hash(JSON.stringify([fields, value])),
  };
  return p;
}
