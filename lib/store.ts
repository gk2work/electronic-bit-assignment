import {
  ayushReply,
  silenceStage,
  interpret,
  scenarioText,
  type Turn,
} from "./conversation";
import { db, run, all, atomic } from "./database";
import { isDeepStrictEqual } from "node:util";
import { mobile, message, type Source, type Entry } from "./workbook";
import {
  stages,
  priorities,
  type Contact,
  type Interaction,
  type ContactUpdate,
} from "./types";
import type { Student, Workspace, Preview, Detail } from "./types";

export function validate(w: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(w) ||
    new Date(w).getUTCDay() !== 1 ||
    new Date(w).toISOString().slice(0, 10) !== w
  )
    throw Error("Select a Monday.");
}
const stamp = () =>
  new Date(Date.now() + 19800000).toISOString().slice(0, 19) + "+05:30";
const audit = async (w: string, who: string, action: string) =>
  await run(
    "INSERT INTO audit_events(week,actor,action,at) VALUES(?,?,?,?)",
    w,
    who,
    action,
    stamp(),
  );
const mask = (p: Source) => (p.phone ? "•••• " + p.phone.slice(-4) : "Held");
async function sources(w: string) {
  return new Map(
    (
      await all<{ sid: string; data: string }>(
        "SELECT sid,data FROM weekly_snapshots WHERE week=?",
        w,
      )
    ).map((r) => [r.sid, JSON.parse(r.data) as Source]),
  );
}
function duplicatePhones(list: Iterable<Source>) {
  const seen = new Set<string>(),
    duplicates = new Set<string>();
  for (const { phone } of list)
    if (phone) {
      if (seen.has(phone)) duplicates.add(phone);
      seen.add(phone);
    }
  return duplicates;
}
function publicFields(p: Source) {
  const { phone, notes, fingerprint, ...rest } = p;
  return rest;
}
export async function preview(
  w: string,
  entries: Entry[],
  origin?: string,
): Promise<Preview[]> {
  validate(w);
  const signatures = new Map(
    origin
      ? (
          await all<{ sid: string; signature: string }>(
            "SELECT sid,signature FROM source_records r JOIN weekly_snapshots s ON r.snapshot=s.id WHERE s.week=? AND r.origin=?",
            w,
            origin,
          )
        ).map((r) => [r.sid, r.signature])
      : [],
  );
  const old = await sources(w),
    merged = new Map(old);
  for (const { p } of entries) merged.set(p.sid, p);
  const duplicates = duplicatePhones(merged.values());
  return entries.map(({ p, row }) => {
    const prior = old.get(p.sid);
    const change = !prior
      ? "New"
      : (!origin || signatures.get(p.sid) === p.fingerprint) &&
          isDeepStrictEqual(
            { ...prior, fingerprint: "" },
            { ...p, fingerprint: "" },
          )
        ? "Unchanged"
        : "Update";
    return {
      row,
      sid: p.sid,
      name: p.name,
      state: p.state,
      mask: mask(p),
      change,
      done: p.done?.length ?? null,
      pending: p.pending?.length ?? null,
      issues: [
        ...p.issues,
        ...(p.phone && duplicates.has(p.phone) ? ["Shared number"] : []),
      ],
    };
  });
}
export async function ingest(
  w: string,
  entries: Entry[],
  digest: string,
  who: string,
  origin?: string,
) {
  return await atomic(async () => {
    const plan = await preview(w, entries, origin);
    if (plan.every((x) => x.change === "Unchanged")) return 0;
    const batch = (
      await run(
        "INSERT INTO imports(week,digest,at) VALUES(?,?,?)",
        w,
        digest,
        stamp(),
      )
    ).lastInsertRowid;
    for (const [i, { row, p }] of entries.entries()) {
      if (plan[i].change === "Unchanged") continue;
      if (
        (await run("INSERT OR IGNORE INTO students VALUES(?)", p.sid)).changes
      )
        await run(
          "INSERT INTO consent_records(sid,state,source,at) VALUES(?,'unknown','default',?)",
          p.sid,
          stamp(),
        );
      const id = (await db
        .prepare(
          "INSERT INTO weekly_snapshots(sid,week,batch,row,data) VALUES(?,?,?,?,?) ON CONFLICT(sid,week) DO UPDATE SET batch=excluded.batch,row=excluded.row,data=excluded.data RETURNING id",
        )
        .get(p.sid, w, batch, row, JSON.stringify(p)))!.id;
      await run(
        "INSERT INTO drafts(id,body,rev,review) VALUES(?,?,1,'pending') ON CONFLICT(id) DO UPDATE SET body=excluded.body,rev=rev+1,review='pending',approved=NULL,reviewer=NULL,at=NULL,reason=NULL",
        id,
        message(p),
      );
      await run("DELETE FROM source_records WHERE snapshot=?", id);
      if (origin)
        await run(
          "INSERT INTO source_records VALUES(?,?,?)",
          id,
          origin,
          p.fingerprint,
        );
      await run("UPDATE mentor_tasks SET resolved=0 WHERE snapshot=?", id);
      await audit(w, who, `Import #${batch} · row ${row} · ${p.sid}`);
    }
    return plan.filter((r) => r.change !== "Unchanged").length;
  });
}
async function roster(w: string, snapshot?: number): Promise<Student[]> {
  type RecordRow = Student & {
    data: string;
    number: string;
    approved: number;
    due: number;
  };
  const records = await all<RecordRow>(
    `SELECT d.*,s.data,s.row,c.state consent,c.source consentSource,c.phone number,
coalesce(j.state,'unsent') delivery,j.due,t.task,t.owner,t.resolved FROM weekly_snapshots s JOIN drafts d ON d.id=s.id
LEFT JOIN consent_records c ON c.id=(SELECT max(id) FROM consent_records WHERE sid=s.sid)
LEFT JOIN deliveries j ON j.snapshot=s.id AND j.mode='simulation' AND j.channel='whatsapp'
LEFT JOIN mentor_tasks t ON t.snapshot=s.id WHERE s.week=? ${snapshot === undefined ? "" : "AND s.id=?"} ORDER BY s.row,s.id`,
    w,
    ...(snapshot === undefined ? [] : [snapshot]),
  );
  const list = records.map((r) => JSON.parse(r.data) as Source);
  const duplicates = duplicatePhones(list);
  return records.map(({ data, number, approved, due, ...r }, i) => {
    const p = list[i],
      dup = !!p.phone && duplicates.has(p.phone);
    const consent =
      r.consent === "opted_in" &&
      (!p.phone || p.phone !== number || !r.consentSource)
        ? "unknown"
        : r.consent || "unknown";
    const exclude = [];
    if (r.review !== "approved" || approved !== r.rev)
      exclude.push("Approval required");
    if (consent === "opted_out") exclude.push("Opted out");
    if (!["unsent", "retry"].includes(r.delivery))
      exclude.push(
        r.delivery === "simulated" ? "Already simulated" : r.delivery,
      );
    if (r.delivery === "retry" && due > Date.now() / 1000)
      exclude.push("Retry later");
    return {
      ...publicFields(p),
      ...r,
      consent,
      mask: mask(p),
      contactHold: !p.phone || dup,
      token: r.id + "-" + r.rev,
      target: "SIM-" + String(r.id).padStart(5, "0"),
      exclude,
      issues: [...p.issues, ...(dup ? ["Shared number"] : [])],
    };
  });
}
export async function workspace(w: string): Promise<Workspace> {
  validate(w);
  return {
    synthetic: process.env.EB_SYNTHETIC === "1",
    week: w,
    weeks: (
      await all<{ week: string }>(
        "SELECT DISTINCT week FROM weekly_snapshots ORDER BY week DESC",
      )
    ).map((r) => r.week),
    students: await roster(w),
    events: await all(
      "SELECT actor,action,at FROM audit_events WHERE week=? ORDER BY id DESC",
      w,
    ),
    imports: await all(
      "SELECT id,digest,at FROM imports WHERE week=? ORDER BY id DESC",
      w,
    ),
    attempts: await all(
      `SELECT s.sid,a.rev,a.body,a.at,a.state,a.receipt FROM delivery_attempts a JOIN deliveries j ON a.delivery=j.id JOIN weekly_snapshots s ON s.id=j.snapshot WHERE s.week=? AND j.mode='simulation' ORDER BY a.id DESC`,
      w,
    ),
  };
}
export async function detail(w: string, id: number): Promise<Detail> {
  validate(w);
  const rows = await all<{ week: string; data: string; delivery: string }>(
    `SELECT s.week,s.data,coalesce(j.state,'unsent') delivery FROM weekly_snapshots s LEFT JOIN deliveries j ON j.snapshot=s.id AND j.mode='simulation' WHERE s.sid=(SELECT sid FROM weekly_snapshots WHERE week=? AND id=?) ORDER BY s.week DESC`,
    w,
    id,
  );
  if (!rows.length) throw Error("Student not found.");
  return {
    notes: JSON.parse(rows.find((x) => x.week === w)!.data).notes,
    history: rows.map(({ week, data, delivery }) => {
      const p = JSON.parse(data);
      return { week, state: p.state, done: p.done?.length ?? null, delivery };
    }),
  };
}
export async function review(
  w: string,
  who: string,
  tokens: string[],
  action: string,
  value: string,
) {
  validate(w);
  await atomic(async () => {
    const requested = new Set(tokens);
    const rows = (await roster(w)).filter((r) => requested.has(r.token));
    const source = await sources(w);
    if (!rows.length || rows.length !== tokens.length)
      throw Error("Selection changed. Refresh the list.");
    for (const r of rows) {
      const p = source.get(r.sid)!;
      if (action === "approve")
        await run(
          "UPDATE drafts SET review='approved',approved=rev,reviewer=?,at=?,reason=NULL WHERE id=?",
          who,
          stamp(),
          r.id,
        );
      else if (action === "reject" && value)
        await run(
          "UPDATE drafts SET review='rejected',approved=NULL,reviewer=?,at=?,reason=? WHERE id=?",
          who,
          stamp(),
          value,
          r.id,
        );
      else if (action === "edit" && value) {
        if (p.notes && value.toLowerCase().includes(p.notes.toLowerCase()))
          throw Error("Remove private mentor notes.");
        await run(
          "UPDATE drafts SET body=?,rev=rev+1,review='pending',approved=NULL,reviewer=NULL,at=NULL,reason=NULL WHERE id=?",
          value,
          r.id,
        );
      } else if (
        ["opted_in", "opted_out", "unknown"].includes(action) &&
        value
      ) {
        if (action === "opted_in" && r.contactHold)
          throw Error("Resolve the contact issue first.");
        await run(
          "INSERT INTO consent_records(sid,state,source,phone,at) VALUES(?,?,?,?,?)",
          r.sid,
          action,
          value,
          p.phone,
          stamp(),
        );
      } else if (
        (action === "task" && value) ||
        action === "resolve" ||
        action === "reopen"
      ) {
        await run(
          "INSERT INTO mentor_tasks VALUES(?,?,?,?) ON CONFLICT(snapshot) DO UPDATE SET task=excluded.task, owner=excluded.owner,resolved=excluded.resolved",
          r.id,
          action === "task"
            ? value
            : r.task || r.issues.join(", ") || "Mentor follow-up",
          who,
          action === "resolve" ? 1 : 0,
        );
      } else throw Error("Provide a message, reason, task or consent source.");
      await audit(
        w,
        who,
        `${action} · ${r.sid} v${r.rev + (action === "edit" ? 1 : 0)}`,
      );
    }
  });
}
export type Provider = (
  target: string,
  body: string,
) => Promise<{
  state: "simulated" | "transient" | "permanent";
  delay?: number;
}>;
const simulator: Provider = async (target) => {
  if (!/^SIM-\d+$/.test(target)) throw Error();
  return { state: "simulated" };
};
export async function dispatch(
  w: string,
  who: string,
  token: string,
  send: Provider = simulator,
) {
  validate(w);
  while (true) {
    const claim = await atomic(async () => {
      // Read just the claimed snapshot. Shared contact holds apply only to real delivery.
      const [r] = await roster(w, Number(token.split("-")[0]));
      if (r?.token !== token) return null;
      if (!r || r.exclude.length) return null;
      const last = Number(
        (await db.prepare("SELECT max(at) t FROM delivery_attempts").get())!.t,
      );
      const wait =
        (last + Number(process.env.EB_INTERVAL ?? 0.25)) * 1000 - Date.now();
      if (wait > 0) return { wait };
      const job = (await db
        .prepare(
          `INSERT INTO deliveries(snapshot,channel,mode,state,count,due) VALUES(?,'whatsapp','simulation','claimed',1,0) ON CONFLICT(snapshot,channel,mode) DO UPDATE SET state='claimed',count=count+1 RETURNING id,count`,
        )
        .get(r.id))!;
      const id = (
        await run(
          "INSERT INTO delivery_attempts(delivery,rev,body,state,at) VALUES(?,?,?,'claimed',?)",
          job.id,
          r.rev,
          r.body,
          Date.now() / 1000,
        )
      ).lastInsertRowid;
      await audit(w, who, "Claim " + r.target + " v" + r.rev);
      return { job, r, id };
    });
    if (!claim) return "excluded";
    if ("wait" in claim) {
      await new Promise((resolve) => setTimeout(resolve, claim.wait));
      continue;
    }
    const { job, r, id } = claim;
    let state = "reconcile",
      due = 0;
    try {
      const result = await send(r.target, r.body);
      if (result.state === "transient") {
        state =
          Number(job.count) >= Number(process.env.EB_MAX_ATTEMPTS ?? 3)
            ? "exhausted"
            : "retry";
        due =
          Date.now() / 1000 +
          Math.max(
            result.delay || 0,
            Number(process.env.EB_BACKOFF ?? 2) * 2 ** (Number(job.count) - 1),
          );
      } else if (["permanent", "simulated"].includes(result.state))
        state = result.state;
    } catch {
      state = "reconcile";
    }
    await atomic(async () => {
      const receipt = state === "simulated" ? "SIM-ACK-" + id : null;
      await run(
        "UPDATE deliveries SET state=?,due=? WHERE id=?",
        state,
        due,
        job.id,
      );
      await run(
        "UPDATE delivery_attempts SET state=?,receipt=? WHERE id=?",
        state,
        receipt,
        id,
      );
      await audit(w, who, [r.target, state, receipt].join(" "));
    });
    return state;
  }
}

// One CRM profile per student, independent of immutable reporting periods.
export async function contacts(): Promise<Contact[]> {
  const rows = await all<
    Contact & {
      data: string | null;
      phone: string | null;
      crmPhone: string | null;
    }
  >(`
 SELECT u.sid,s.id snapshot,s.week,s.data,c.state consent,c.phone,
 m.email,m.mobile crmPhone,p.name,p.role,p.mentor,p.phase,p.priority,p.tag,p.due,p.nextAction,p.version
 FROM students u
 LEFT JOIN weekly_snapshots s ON s.id=(SELECT id FROM weekly_snapshots WHERE sid=u.sid ORDER BY week DESC LIMIT 1)
 LEFT JOIN consent_records c ON c.id=(SELECT max(id) FROM consent_records WHERE sid=u.sid)
 LEFT JOIN crm_profiles p ON p.sid=u.sid LEFT JOIN crm_methods m ON m.sid=u.sid
 ORDER BY coalesce(p.updated,'') DESC,u.sid`);
  return rows.map(({ data, phone, crmPhone, ...r }) => {
    const source: Source | null = data ? JSON.parse(data) : null;
    return {
      ...r,
      email: r.email || "",
      crmMask: crmPhone ? "•••• " + crmPhone.slice(-4) : "",
      name: r.name || source?.name || "",
      role: r.role || source?.role || "",
      mentor: r.mentor || "",
      phase: r.phase || (source ? "Mentoring" : "New"),
      priority: r.priority || "Normal",
      tag: r.tag || "",
      due: r.due || "",
      nextAction: r.nextAction || "",
      version: r.version || 0,
      progress: source?.state || "",
      mask: source ? mask(source) : "No contact",
      consent:
        r.consent === "opted_in" && (!source?.phone || phone !== source.phone)
          ? "unknown"
          : r.consent || "unknown",
    };
  });
}
export async function timeline(sid: string) {
  return await all<Interaction>(
    `
 SELECT kind,description,actor,at FROM crm_interactions WHERE sid=?
 UNION ALL
 SELECT 'Weekly progress',s.week||' · '||json_extract(data,'$.state'), 'Workbook',i.at FROM weekly_snapshots s JOIN imports i ON i.id=s.batch WHERE s.sid=?
 UNION ALL
 SELECT 'Simulation',s.week||' · '||a.state||' '||coalesce(a.receipt,''),'Simulator',strftime('%Y-%m-%dT%H:%M:%S',a.at,'unixepoch','+330 minutes')||'+05:30' FROM delivery_attempts a JOIN deliveries j ON a.delivery=j.id JOIN weekly_snapshots s ON s.id=j.snapshot WHERE s.sid=? AND j.mode='simulation'
 ORDER BY at DESC`,
    sid,
    sid,
    sid,
  );
}
export async function updateContact(
  w: string,
  who: string,
  action: string,
  input: ContactUpdate,
) {
  validate(w);
  function field(v: unknown, max = 100) {
    if (v === undefined) return "";
    if (typeof v !== "string" || v.trim().length > max)
      throw Error("Invalid field or text too long.");
    return v.trim();
  }
  if (action === "assign") {
    const mentor = field(input.mentor);
    if (
      !mentor ||
      !Array.isArray(input.targets) ||
      !input.targets.length ||
      input.targets.length > 1000
    )
      throw Error("Select up to 1,000 contacts and a mentor.");
    const targets = input.targets;
    return await atomic(async () => {
      const current = new Map((await contacts()).map((c) => [c.sid, c]));
      if (new Set(targets.map((t) => t.sid)).size !== targets.length)
        throw Error("Duplicate contacts.");
      for (const t of targets) {
        const r = current.get(t.sid);
        if (!r || r.version !== t.version)
          throw Error("Selection changed. Refresh contacts.");
        await run(
          "INSERT INTO crm_profiles(sid,mentor,phase,version,updated) VALUES(?,?,?,1,?) ON CONFLICT(sid) DO UPDATE SET mentor=excluded.mentor,version=crm_profiles.version+1,updated=excluded.updated",
          r.sid,
          mentor,
          r.phase,
          stamp(),
        );
        await run(
          "INSERT INTO crm_interactions(sid,kind,description,actor,at) VALUES(?,?,?,?,?)",
          r.sid,
          "Owner assigned",
          mentor,
          who,
          stamp(),
        );
      }
      await audit(
        w,
        who,
        "Assigned " + targets.length + " contacts to " + mentor,
      );
    });
  }
  const sid = field(input.sid, 150);
  if (!sid) throw Error("A student ID is required.");
  await atomic(async () => {
    const exists = await db
      .prepare("SELECT sid FROM students WHERE sid=?")
      .get(sid);
    if (action === "create") {
      if (exists)
        throw Error("Student ID already exists. Open the existing contact.");
      if (!/^[a-z0-9_-]{1,60}$/i.test(sid))
        throw Error("Use letters, numbers, underscores or hyphens for the ID.");
      await run("INSERT INTO students(sid) VALUES(?)", sid);
      await run(
        "INSERT INTO consent_records(sid,state,source,at) VALUES(?,'unknown','default',?)",
        sid,
        stamp(),
      );
    } else if (!exists) throw Error("Contact not found.");
    let kind = "Profile updated",
      description = "";
    if (action === "log") {
      kind = field(input.kind);
      description = field(input.description, 2000);
      if (!["Note", "Call", "Meeting", "Email"].includes(kind) || !description)
        throw Error("Add a valid activity and description.");
    } else if (action === "create" || action === "save") {
      const prev = (await contacts()).find((c) => c.sid === sid)!;
      if (action === "save" && prev.version !== input.version)
        throw Error("This contact has changed. Refresh and reopen it.");
      const name = field(input.name, 150),
        role = field(input.role, 150),
        mentor = field(input.mentor),
        tag = field(input.tag),
        due = field(input.due),
        nextAction = field(input.nextAction, 350);
      const phase = input.phase || "New",
        priority = input.priority || "Normal";
      if (!name || !stages.includes(phase) || !priorities.includes(priority))
        throw Error("Check the name, stage and priority.");
      if (
        due &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(due) ||
          !Number.isFinite(Date.parse(due)) ||
          new Date(due).toISOString().slice(0, 10) !== due ||
          !nextAction)
      )
        throw Error("Add an action and valid due date.");
      const email = field(input.email ?? prev.email, 200),
        number = field(input.mobile, 16);
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
        throw Error("Check the email address.");
      if (number && (!mobile(number).phone || number.startsWith("=")))
        throw Error("Enter a valid Indian mobile number.");
      await run(
        "INSERT INTO crm_methods(sid,email,mobile) VALUES(?,?,?) ON CONFLICT(sid) DO UPDATE SET email=excluded.email,mobile=coalesce(excluded.mobile,crm_methods.mobile)",
        sid,
        email,
        mobile(number).phone,
      );
      const changed = [
        (number || email !== prev.email) && "Contact details updated",
        prev.phase !== phase && prev.phase + " → " + phase,
        prev.mentor !== mentor && "Owner · " + (mentor || "Unassigned"),
        prev.priority !== priority && priority + " priority",
        prev.due !== due && "Due · " + (due || "Cleared"),
        prev.nextAction !== nextAction && (nextAction || "Follow-up cleared"),
        prev.tag !== tag && "Tag · " + (tag || "Cleared"),
      ].filter(Boolean);
      if (action === "create") kind = "Contact created";
      description = changed.join(" · ") || "Profile details saved";
      const baseline = await db
        .prepare(
          "SELECT data FROM weekly_snapshots WHERE sid=? ORDER BY week DESC LIMIT 1",
        )
        .get(sid);
      const src = baseline ? JSON.parse(String(baseline.data)) : {};
      await run(
        "INSERT INTO crm_profiles(sid,name,role,mentor,phase,priority,tag,due,nextAction,version,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(sid) DO UPDATE SET name=excluded.name,role=excluded.role,mentor=excluded.mentor,phase=excluded.phase,priority=excluded.priority,tag=excluded.tag,due=excluded.due,nextAction=excluded.nextAction,version=excluded.version,updated=excluded.updated",
        sid,
        name === src.name ? "" : name,
        role === src.role ? "" : role,
        mentor,
        phase,
        priority,
        tag,
        due,
        nextAction,
        prev.version + 1,
        stamp(),
      );
    } else throw Error("Unknown CRM action.");
    await run(
      "INSERT INTO crm_interactions(sid,kind,description,actor,at) VALUES(?,?,?,?,?)",
      sid,
      kind,
      description,
      who,
      stamp(),
    );
    await audit(w, who, kind + " · " + sid);
  });
}

async function practiceContact(sid: string, w: string) {
  validate(w);
  const c = (await contacts()).find((r) => r.sid === sid);
  if (!c) throw Error("Contact not found.");
  const r = (
    await all<{ data: string; body: string; rev: number; review: string }>(
      "SELECT s.data,d.body,d.rev,d.review FROM weekly_snapshots s JOIN drafts d ON s.id=d.id WHERE s.sid=? AND s.week=?",
      sid,
      w,
    )
  )[0];
  const p: Source | undefined = r && JSON.parse(r.data);
  const topic = p?.pending?.[0] || "";
  const draft =
    r?.body ||
    (c.name ? "Hi " + c.name.split(/\s+/)[0] + "!" : "Hello!") +
      " How is your learning going this week? Is there anything you’d like help with?";
  return {
    draft,
    topic,
    step: p?.step || "",
    rev: r?.rev || 0,
    review: r?.review || "Practice greeting",
    blocked: c.consent === "opted_out",
    notes: p?.notes,
  };
}
export async function practice(sid: string, w: string) {
  const { notes, ...info } = await practiceContact(sid, w);
  const turns = await all<Turn>(
    "SELECT id,side,body,at FROM practice_turns WHERE sid=? AND week=? AND id>coalesce((SELECT max(id) FROM practice_turns WHERE sid=? AND week=? AND side='reset'),0) ORDER BY id",
    sid,
    w,
    sid,
    w,
  );
  return { ...info, turns };
}
export async function rehearse(
  sid: string,
  w: string,
  input: {
    action: string;
    body?: string;
    choice?: string;
    auto?: boolean;
    last: number;
    rev: number;
  },
  inferred?: ReturnType<typeof ayushReply> | null,
) {
  return await atomic(async () => {
    const info = await practice(sid, w);
    const last = info.turns.at(-1);
    if ((last?.id || 0) !== input.last || info.rev !== input.rev)
      throw Error("Conversation changed. Reopen it to refresh.");
    const add = async (side: string, body: string) =>
      await run(
        "INSERT INTO practice_turns(sid,week,side,body,at) VALUES(?,?,?,?,?)",
        sid,
        w,
        side,
        body,
        stamp(),
      );
    if (input.action === "reset") {
      if (last) await add("reset", "");
    } else {
      if (
        info.blocked ||
        (last?.side === "student" &&
          interpret(last.body).label === "Opt-out request")
      )
        throw Error("Messaging is paused.");
      const body = typeof input.body === "string" ? input.body.trim() : "";
      const { notes } = await practiceContact(sid, w);
      if (
        body.length > 4000 ||
        (notes && body.toLowerCase().includes(notes.toLowerCase()))
      )
        throw Error(
          "Keep practice messages under 4,000 characters and omit private notes.",
        );
      if (input.action === "advance") {
        const stage = silenceStage(info.turns);
        if (stage === null || stage >= 72) throw Error("No follow-up is due.");
        const focus = info.topic || "your current module";
        if (stage === 48)
          await add(
            "system",
            "72h · No reply. Pause outreach for founder review.",
          );
        else {
          await add(
            "system",
            stage + 24 + "h · Simulated time without a reply.",
          );
          await add(
            "founder",
            stage === 0
              ? "Just checking in. How is " + focus + " going?"
              : "Would you like help with one example from " +
                  focus +
                  "? You can reply whenever you’re ready.",
          );
        }
      } else if (input.action === "send" && body) {
        await add("founder", body);
        if (input.choice && input.choice !== "Custom reply")
          await add(
            input.choice === "No reply" ? "system" : "student",
            scenarioText(input.choice, info.topic, info.step),
          );
      } else if (input.action === "reply" && last) {
        if (input.choice === "No reply") {
          if (last.side !== "founder" || silenceStage(info.turns) !== null)
            throw Error("Choose a student reply or advance the simulation.");
          await add("system", scenarioText("No reply", info.topic, info.step));
        } else {
          const student =
            body ||
            (input.choice && input.choice !== "Custom reply"
              ? scenarioText(input.choice, info.topic, info.step)
              : "");
          if (!student) throw Error("Enter a student reply.");
          await add("student", student);
          const next =
            interpret(student).label === "Opt-out request"
              ? interpret(student)
              : (inferred ??
                ayushReply(
                  student,
                  info.topic,
                  info.step,
                  info.turns.findLast((t) => t.side === "founder")?.body,
                ));
          if (input.auto !== false && next.suggestion)
            await add("founder", next.suggestion);
        }
      } else throw Error("Enter a message first.");
    }
    return await practice(sid, w);
  });
}

export { db, all, run, atomic, audit, roster, sources };
