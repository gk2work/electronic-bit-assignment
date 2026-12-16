import { createHmac, timingSafeEqual } from "node:crypto";
import { all, atomic, audit, db, roster, run, validate } from "./store";
import { aiConfig, classify } from "./nemotron";
import { hash } from "./workbook";
import { readSource, originKey, type Batch } from "./source";
import { interpret, ayushReply } from "./conversation";

const e = process.env;
const required = [
  "WA_TOKEN",
  "WA_PHONE_NUMBER_ID",
  "WA_GRAPH_VERSION",
  "WA_TEMPLATE",
  "WA_LANGUAGE",
  "WA_APP_SECRET",
  "WA_VERIFY_TOKEN",
];
export function waMode() {
  if (
    e.EB_SYNTHETIC === "1" ||
    required.some((k) => !e[k]?.trim()) ||
    !/^v\d+\.\d+$/.test(e.WA_GRAPH_VERSION!) ||
    !/^\d+$/.test(e.WA_PHONE_NUMBER_ID!) ||
    !/^\w+$/.test(e.WA_TEMPLATE!)
  )
    return "off";
  if (e.WA_MODE === "sandbox" && /^\+91[6-9]\d{9}$/.test(e.WA_TEST_TO || ""))
    return "sandbox";
  if (
    e.WA_MODE === "live" &&
    e.WA_LIVE_CONFIRM === "ENABLE_FOUNDER_SEND" &&
    e.EB_SOURCE_ID &&
    ["rest", "postgres"].includes(e.EB_SOURCE || "")
  )
    return "live";
  return "off";
}
export function waConfig() {
  return {
    mode: waMode(),
    missing: required.filter((k) => !e[k]),
    sender: e.WA_PHONE_NUMBER_ID?.slice(-4) || "",
    template: e.WA_TEMPLATE || "",
    language: e.WA_LANGUAGE || "",
    test: e.WA_TEST_TO?.slice(-4) || "",
  };
}
const sample =
  "Demo learner, your practice update is ready. Review the example exercise.";
const flat = (text: string) => text.replace(/\s+/g, " ").trim();
const render = (body: string) =>
  "Your weekly learning update: " + flat(body) + " Reply if you need help.";
const phoneHash = (phone: string) => hash("whatsapp/" + phone);
async function suppressed(phone: string) {
  return !!(await db
    .prepare("SELECT 1 FROM wa_suppressed WHERE phone=?")
    .get(phoneHash(phone)));
}
type Job = {
  snapshot: number;
  state: string;
  updated: number;
  tries: number;
  due: number;
  wamid: string | null;
};
async function inspection(w: string, token: string, batch: Batch | null) {
  const mode = waMode();
  validate(w);
  if (mode === "off") throw Error("Provider disabled.");
  if (mode === "sandbox") {
    const phone = e.WA_TEST_TO!;
    if (
      token !== "sandbox" ||
      (await suppressed(phone)) ||
      (await db
        .prepare(
          "SELECT 1 FROM weekly_snapshots WHERE json_extract(data,'$.phone')=? LIMIT 1",
        )
        .get(phone)) ||
      (await db.prepare("SELECT 1 FROM crm_methods WHERE mobile=?").get(phone))
    )
      throw Error("Test destination blocked.");
    return {
      snapshot: 0,
      phone,
      body: sample,
      rev: 0,
      mode,
      identity: "Configured test recipient",
    };
  }
  if (!batch || batch.origin !== originKey())
    throw Error("Fresh production data required.");
  const r = (await roster(w)).find((x) => x.token === token);
  if (
    !r ||
    r.review !== "approved" ||
    r.exclude.includes("Approval required") ||
    r.reviewer !== "Ayush Malpani"
  )
    throw Error("Founder approval required for this revision.");
  const record = batch.entries.find((x) => x.p.sid === r.sid);
  const origin = await db
    .prepare("SELECT origin,signature FROM source_records WHERE snapshot=?")
    .get(r.id);
  if (
    !record ||
    origin?.origin !== batch.origin ||
    origin?.signature !== record.p.fingerprint
  )
    throw Error("Sync the current production record and approve it first.");
  const phone = record.p.phone;
  if (
    !phone ||
    r.contactHold ||
    batch.entries.some((x) => x.p.sid !== r.sid && x.p.phone === phone) ||
    !record.verified ||
    r.state === "Needs review" ||
    !r.step ||
    !r.name ||
    !r.role ||
    r.issues.some((i) => i !== "Mentor follow-up")
  )
    throw Error("Resolve data and contact holds first.");
  if (
    record.consent !== "opted_in" ||
    !record.evidence ||
    !Number.isFinite(Date.parse(record.at)) ||
    Date.parse(record.at) > Date.now() ||
    r.consent !== "opted_in" ||
    (await suppressed(phone))
  )
    throw Error(
      "Documented opt-in required in both systems. Check suppressions.",
    );
  if (!r.body.trim() || render(r.body).length > 1024 || /\d{10,}/.test(r.body))
    throw Error("Review message length and private information.");
  return {
    snapshot: r.id,
    origin: batch.origin,
    signature: record.p.fingerprint,
    phone,
    body: r.body,
    rev: r.rev,
    mode,
    identity: r.sid,
  };
}
function fingerprint(plan: Awaited<ReturnType<typeof inspection>>) {
  return hash(
    JSON.stringify([
      plan,
      e.WA_PHONE_NUMBER_ID,
      e.WA_TEMPLATE,
      e.WA_LANGUAGE,
      e.WA_GRAPH_VERSION,
    ]),
  );
}
async function fresh(w: string) {
  if (waMode() === "live") return readSource(w);
  return null;
}
async function checkJob(snapshot: number) {
  const job = (await db
    .prepare("SELECT * FROM wa_outbox WHERE snapshot=?")
    .get(snapshot)) as Job | undefined;
  if (
    job &&
    (job.state !== "retry" ||
      job.due > Date.now() ||
      job.tries >= Number(e.EB_MAX_ATTEMPTS || 3))
  )
    throw Error("Already processed, waiting or requires reconciliation.");
}
export async function prepareWA(w: string, token: string) {
  const plan = await inspection(w, token, await fresh(w));
  await checkJob(plan.snapshot);
  return {
    confirm: fingerprint(plan),
    identity: plan.identity,
    text: render(plan.body),
    mask: "•••• " + plan.phone.slice(-4),
    mode: plan.mode,
  };
}
async function submitMeta(phone: string, body: string, replyTo?: string) {
  const res = await fetch(
    "https://graph.facebook.com/" +
      e.WA_GRAPH_VERSION +
      "/" +
      e.WA_PHONE_NUMBER_ID +
      "/messages",
    {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: "Bearer " + e.WA_TOKEN,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phone.slice(1),
        ...(replyTo
          ? {
              type: "text",
              context: { message_id: replyTo },
              text: { body, preview_url: false },
            }
          : {
              type: "template",
              template: {
                name: e.WA_TEMPLATE,
                language: { code: e.WA_LANGUAGE },
                components: [
                  {
                    type: "body",
                    parameters: [{ type: "text", text: flat(body) }],
                  },
                ],
              },
            }),
      }),
    },
  );
  const retry = res.headers.get("retry-after") || "0";
  const delay = /^\d+$/.test(retry)
    ? Number(retry) * 1000
    : Math.max(0, Date.parse(retry) - Date.now()) || 0;
  if (res.status === 429) return { state: "retry", delay };
  const payload = await res.json().catch(() => null);
  if (
    res.ok &&
    typeof payload?.messages?.[0]?.id === "string" &&
    payload.messages[0].id.startsWith("wamid.")
  )
    return { state: "accepted", wamid: payload.messages[0].id };
  if (res.status === 408 || res.status >= 500 || res.ok)
    return { state: "reconcile" };
  return { state: "permanent" };
}
export async function sendWA(
  w: string,
  token: string,
  confirmation: string,
  actor: string,
) {
  const batch = await fresh(w);
  const { plan, id, tries } = await atomic(async () => {
    const plan = await inspection(w, token, batch);
    if (fingerprint(plan) !== confirmation)
      throw Error("Confirmation expired. Preview again.");
    await checkJob(plan.snapshot);
    await checkReplyCooldown();
    const last = Number(
      (await db.prepare("SELECT max(at) t FROM wa_attempts").get())!.t,
    );
    const interval = Math.max(250, Number(e.EB_INTERVAL || 0.25) * 1000);
    if (
      !Number.isFinite(interval) ||
      Date.now() - last < interval ||
      (await db
        .prepare("SELECT 1 FROM wa_outbox WHERE state='retry' AND due>?")
        .get(Date.now()))
    )
      throw Error("Provider cooldown. Wait before submitting.");
    const tries = Number(
      (await db
        .prepare(
          "INSERT INTO wa_outbox(snapshot,state,tries,due,phone,updated) VALUES(?,'claimed',1,0,?,?) ON CONFLICT(snapshot) DO UPDATE SET state='claimed',tries=tries+1,updated=excluded.updated RETURNING tries",
        )
        .get(plan.snapshot, phoneHash(plan.phone), Date.now()))!.tries,
    );
    const id = (
      await run(
        "INSERT INTO wa_attempts(snapshot,rev,body,state,at) VALUES(?,?,?,'claimed',?)",
        plan.snapshot,
        plan.rev,
        render(plan.body),
        Date.now(),
      )
    ).lastInsertRowid;
    await audit(
      w,
      actor,
      plan.mode + " WhatsApp claim · " + plan.identity + " v" + plan.rev,
    );
    return { plan, id, tries };
  });
  let result: { state: string; delay?: number; wamid?: string };
  try {
    result = await submitMeta(plan.phone, plan.body);
  } catch {
    result = { state: "reconcile" };
  }
  return await atomic(async () => {
    const state =
      result.state === "retry" && tries >= Number(e.EB_MAX_ATTEMPTS || 3)
        ? "exhausted"
        : result.state;
    const due =
      Date.now() +
      Math.max(
        result.delay || 0,
        1000 * Number(e.EB_BACKOFF || 2) * 2 ** (tries - 1),
      );
    await run(
      "UPDATE wa_outbox SET state=?,due=?,wamid=?,updated=? WHERE snapshot=?",
      state,
      due,
      result.wamid || null,
      Date.now(),
      plan.snapshot,
    );
    await run(
      "UPDATE wa_attempts SET state=?,wamid=? WHERE id=?",
      state,
      result.wamid || null,
      id,
    );
    if (result.wamid) await applyStatus(result.wamid);
    await audit(
      w,
      actor,
      plan.mode + " WhatsApp · " + plan.identity + " · " + state,
    );
    return state;
  });
}
export async function providerHistory(w: string) {
  return {
    outbox: await all<
      Pick<Job, "state" | "tries" | "updated" | "due"> & { sid: string }
    >(
      `SELECT coalesce(s.sid,'Test') sid,j.state,j.tries,j.updated,j.due FROM wa_outbox j LEFT JOIN weekly_snapshots s ON s.id=j.snapshot WHERE s.week=? OR j.snapshot=0 ORDER BY j.updated DESC`,
      w,
    ),
    inbox: await all(
      `SELECT coalesce((SELECT CASE WHEN count(distinct s.sid)=1 THEN min(s.sid) END FROM wa_outbox j JOIN weekly_snapshots s ON s.id=j.snapshot WHERE j.phone=e.phone),'Unmatched') sid,e.body,e.at,e.status FROM wa_events e WHERE e.status IN ('inbound','opt-out') ORDER BY e.at DESC LIMIT 50`,
    ),
  };
}
async function applyStatus(id: string) {
  const status = await db
    .prepare(
      `SELECT status FROM wa_events WHERE wamid=? AND status IN ('sent','delivered','read','failed') ORDER BY CASE status WHEN 'read' THEN 4 WHEN 'delivered' THEN 3 WHEN 'failed' THEN 2 ELSE 1 END DESC LIMIT 1`,
    )
    .get(id);
  if (status)
    await run("UPDATE wa_answers SET state=? WHERE wamid=?", status.status, id);
  if (status)
    await run(
      "UPDATE wa_outbox SET state=?,updated=? WHERE wamid=?",
      status.status,
      Date.now(),
      id,
    );
}
export function validSignature(bytes: Buffer, signature: string) {
  if (!e.WA_APP_SECRET || !/^sha256=[a-f0-9]{64}$/.test(signature))
    return false;
  return timingSafeEqual(
    createHmac("sha256", e.WA_APP_SECRET).update(bytes).digest(),
    Buffer.from(signature.slice(7), "hex"),
  );
}
export async function webhook(bytes: Buffer, signature: string) {
  if (
    !validSignature(bytes, signature) ||
    e.EB_SYNTHETIC === "1" ||
    !e.WA_PHONE_NUMBER_ID
  )
    return false;
  const payload = JSON.parse(bytes.toString());
  if (payload.object !== "whatsapp_business_account") return false;
  await atomic(async () => {
    for (const entry of payload.entry || [])
      for (const { value } of entry.changes || []) {
        if (value?.metadata?.phone_number_id !== e.WA_PHONE_NUMBER_ID) continue;
        for (const status of value.statuses || []) {
          if (
            !status.id ||
            !["sent", "delivered", "failed", "read"].includes(status.status)
          )
            continue;
          await run(
            "INSERT OR IGNORE INTO wa_events VALUES(?,?,NULL,?,NULL,?)",
            status.id + "/" + status.status,
            status.id,
            status.status,
            Date.now(),
          );
          await applyStatus(status.id);
        }
        for (const msg of value.messages || []) {
          if (!msg.id || !/^91[6-9]\d{9}$/.test(msg.from)) continue;
          const phone = phoneHash("+" + msg.from);
          const text = String(
            msg.text?.body ||
              msg.button?.text ||
              msg.interactive?.button_reply?.title ||
              "[Non-text message]",
          ).slice(0, 4000);
          const stop = interpret(text).label === "Opt-out request";
          await run(
            "INSERT OR IGNORE INTO wa_events VALUES(?,?,?,?,?,?)",
            "in/" + msg.id,
            msg.id,
            phone,
            stop ? "opt-out" : "inbound",
            text,
            Date.now(),
          );
          const received = Number(msg.timestamp) * 1000;
          if (
            Number.isSafeInteger(received) &&
            received > 0 &&
            received <= Date.now()
          ) {
            const linked = await all<{
              snapshot: number;
              week: string;
              sid: string;
            }>(
              `SELECT j.snapshot,s.week,s.sid FROM wa_outbox j JOIN weekly_snapshots s ON s.id=j.snapshot JOIN wa_attempts a ON a.wamid=j.wamid WHERE j.phone=? AND a.at<? AND j.state IN ('accepted','sent','delivered','read') ORDER BY a.at DESC`,
              phone,
              received + 1000,
            );
            if (linked.length && new Set(linked.map((x) => x.sid)).size === 1) {
              const { snapshot, week, sid } = linked[0];
              const added = await run(
                "INSERT OR IGNORE INTO wa_threads VALUES(?,?,?,NULL)",
                "in/" + msg.id,
                snapshot,
                received,
              );
              if (added.changes) {
                await run(
                  "DELETE FROM wa_reminders WHERE snapshot=?",
                  snapshot,
                );
                if (interpret(text).label === "Needs support")
                  await escalate(
                    snapshot,
                    week,
                    sid,
                    "Student requested support",
                  );
              }
            }
          }
          if (stop)
            await run(
              "INSERT OR IGNORE INTO wa_suppressed VALUES(?,?)",
              phone,
              Date.now(),
            );
        }
      }
  });
  return true;
}

async function checkReplyCooldown() {
  const last = await db.prepare("SELECT max(at) t FROM wa_answers").get();
  if (
    await db
      .prepare("SELECT 1 FROM wa_answers WHERE state='retry' AND at>?")
      .get(Date.now())
  )
    throw Error("Provider cooldown.");
  if (
    Date.now() - Number(last?.t) <
    Math.max(250, Number(e.EB_INTERVAL || 0.25) * 1000)
  )
    throw Error("Wait before sending again.");
}
async function escalate(
  snapshot: number,
  week: string,
  sid: string,
  task: string,
) {
  await run(
    "INSERT INTO mentor_tasks VALUES(?,?,?,0) ON CONFLICT(snapshot) DO UPDATE SET resolved=0,task=CASE WHEN mentor_tasks.resolved=1 THEN excluded.task ELSE mentor_tasks.task END",
    snapshot,
    task,
    "Ayush Malpani",
  );
  await audit(week, "Inbox", task + " · " + sid);
}
const hour = 3600000;
export async function followups(now = Date.now()) {
  return atomic(async () => {
    const due = await all<{
      snapshot: number;
      week: string;
      sid: string;
      at: number;
      stage: number;
    }>(
      `SELECT s.id snapshot,s.week,s.sid,a.at,coalesce(r.stage,0) stage FROM wa_outbox j JOIN weekly_snapshots s ON s.id=j.snapshot JOIN wa_attempts a ON a.wamid=j.wamid LEFT JOIN wa_reminders r ON r.snapshot=s.id WHERE j.state IN ('delivered','read') AND a.at<=? AND NOT EXISTS(SELECT 1 FROM wa_events e WHERE e.phone=j.phone AND e.at>=a.at) AND NOT EXISTS(SELECT 1 FROM wa_suppressed p WHERE p.phone=j.phone) AND (SELECT state FROM consent_records c WHERE c.sid=s.sid ORDER BY id DESC LIMIT 1)='opted_in'`,
      now - 24 * hour,
    );
    for (const item of due) {
      const stage =
        now - item.at >= 72 * hour ? 72 : now - item.at >= 48 * hour ? 48 : 24;
      if (stage <= item.stage) continue;
      await run(
        "INSERT INTO wa_reminders VALUES(?,?,?) ON CONFLICT(snapshot) DO UPDATE SET stage=excluded.stage,at=excluded.at",
        item.snapshot,
        stage,
        now,
      );
      if (stage === 72)
        await escalate(
          item.snapshot,
          item.week,
          item.sid,
          "72h without a reply. Review with mentor",
        );
      else
        await audit(
          item.week,
          "Inbox",
          stage + "h follow-up prepared · " + item.sid,
        );
    }
  });
}
type Thread = {
  blocked: number;
  event: string;
  snapshot: number;
  sid: string;
  received: number;
  owner: string | null;
  body: string;
  status: string;
  answer: string | null;
  result: string | null;
};
const threads = `SELECT CASE WHEN EXISTS(SELECT 1 FROM wa_suppressed p WHERE p.phone=e.phone) THEN 1 ELSE 0 END blocked,t.*,s.sid,e.body,e.status,a.body answer,a.state result FROM wa_threads t JOIN weekly_snapshots s ON s.id=t.snapshot JOIN wa_events e ON t.event=e.event LEFT JOIN wa_answers a ON a.event=t.event WHERE s.week=? ORDER BY t.received DESC,t.event DESC`;
export async function inbox(w: string) {
  validate(w);
  const rows = await roster(w),
    items = await all<Thread>(threads, w);
  const map = new Map(rows.map((r) => [r.id, r]));
  const jobs = await all<{
    snapshot: number;
    state: string;
    stage: number | null;
  }>(
    `SELECT j.snapshot,j.state,r.stage FROM wa_outbox j JOIN weekly_snapshots s ON s.id=j.snapshot LEFT JOIN wa_reminders r ON r.snapshot=s.id WHERE s.week=?`,
    w,
  );
  const data = items.map((item) => {
    const r = map.get(item.snapshot)!;
    const signal = ayushReply(item.body, r.pending?.[0] || "", r.step);
    return {
      ...item,
      name: r.name,
      mask: r.mask,
      ...signal,
      open:
        waMode() === "live" &&
        !item.blocked &&
        item.status === "inbound" &&
        !item.result &&
        item.received > Date.now() - 24 * hour &&
        r.consent === "opted_in" &&
        !r.contactHold,
    };
  });
  return {
    aiEnabled: e.EB_INBOX_AI === "1" && aiConfig().available,
    mode: waMode(),
    data,
    metrics: {
      submitted: jobs.length,
      delivered: jobs.filter((x) => ["delivered", "read"].includes(x.state))
        .length,
      read: jobs.filter((x) => x.state === "read").length,
      responded: new Set(items.map((x) => x.snapshot)).size,
      failed: jobs.filter((x) =>
        ["permanent", "failed", "exhausted"].includes(x.state),
      ).length,
      simulated: rows.filter((r) => r.delivery === "simulated").length,
    },
    reminders: jobs
      .filter((x) => x.stage)
      .map((x) => {
        const r = map.get(x.snapshot)!;
        return {
          sid: r.sid,
          name: r.name,
          stage: x.stage,
          body:
            x.stage === 72
              ? "Paused for mentor review"
              : x.stage === 48
                ? "Would you like help with one example from " +
                  (r.pending?.[0] || "your current module") +
                  "?"
                : "How is " +
                  (r.pending?.[0] || "your current module") +
                  " going this week?",
        };
      }),
  };
}
export async function manage(
  w: string,
  event: string,
  actor: string,
  action: string,
) {
  validate(w);
  return atomic(async () => {
    const item = (await all<Thread>(threads, w)).find((t) => t.event === event);
    if (!item) throw Error("Refresh the inbox.");
    if (action === "take")
      await run("UPDATE wa_threads SET owner=? WHERE event=?", actor, event);
    else if (action === "mentor")
      await escalate(
        item.snapshot,
        w,
        item.sid,
        "Founder requested mentor review",
      );
    else throw Error("Unknown inbox action.");
    await audit(w, actor, action + " · " + item.sid);
  });
}
export async function reply(
  w: string,
  event: string,
  body: string,
  actor: string,
) {
  if (
    waMode() !== "live" ||
    actor !== "Ayush Malpani" ||
    !body.trim() ||
    body.length > 1000 ||
    /\d{10,}/.test(body)
  )
    throw Error("Review live configuration and reply text.");
  const batch = await readSource(w);
  const job = await atomic(async () => {
    const items = await all<Thread>(threads, w);
    const item = items.find((t) => t.event === event);
    if (
      !item ||
      item.owner !== actor ||
      item.result ||
      item.status !== "inbound" ||
      item.received <= Date.now() - 24 * hour ||
      items.find((t) => t.sid === item.sid)?.event !== event
    )
      throw Error("Take over the latest unanswered message within 24 hours.");
    const r = (await roster(w)).find((x) => x.id === item.snapshot)!;
    const plan = await inspection(w, r.token, batch);
    const record = batch.entries.find((x) => x.p.sid === item.sid)!;
    if (
      record.p.notes &&
      body.toLowerCase().includes(record.p.notes.toLowerCase())
    )
      throw Error("Remove private notes.");
    const incoming = await db
      .prepare("SELECT wamid FROM wa_events WHERE event=? AND phone=?")
      .get(event, phoneHash(plan.phone));
    if (!incoming) throw Error("Recipient changed.");
    if (
      await db
        .prepare(
          "SELECT 1 FROM wa_events WHERE phone=? AND event<>? AND status IN ('inbound','opt-out') AND at>(SELECT at FROM wa_events WHERE event=?)",
        )
        .get(phoneHash(plan.phone), event, event)
    )
      throw Error("A newer reply arrived. Refresh the inbox.");
    await checkReplyCooldown();
    const last = Number(
      (await db.prepare("SELECT max(at) t FROM wa_attempts").get())?.t,
    );
    if (
      Date.now() - last < Math.max(250, Number(e.EB_INTERVAL || 0.25) * 1000) ||
      (await db
        .prepare("SELECT 1 FROM wa_outbox WHERE state='retry' AND due>?")
        .get(Date.now()))
    )
      throw Error("Provider cooldown.");
    await run(
      "INSERT INTO wa_answers VALUES(?,?,'claimed',?,NULL)",
      event,
      body,
      Date.now(),
    );
    await audit(w, actor, "Reply claimed · " + r.sid);
    return { phone: plan.phone, id: String(incoming.wamid), sid: r.sid };
  });
  const result = await submitMeta(job.phone, body, job.id).catch(() => ({
    state: "reconcile",
    delay: 0,
    wamid: undefined,
  }));
  return atomic(async () => {
    await run(
      "UPDATE wa_answers SET state=?,wamid=? WHERE event=?",
      result.state,
      result.wamid || null,
      event,
    );
    if (result.state === "retry")
      await run(
        "UPDATE wa_answers SET at=? WHERE event=?",
        Date.now() + Math.max(result.delay || 0, 2000),
        event,
      );
    if (result.wamid) await applyStatus(result.wamid);
    await audit(w, actor, "Reply " + result.state + " · " + job.sid);
    return result.state;
  });
}

export async function practiceInbox(w: string) {
  validate(w);
  const rows = await roster(w);
  const turns = await all<{
    id: number;
    sid: string;
    body: string;
    at: string;
  }>(
    `SELECT id,sid,body,at FROM practice_turns t WHERE week=? AND side='student' AND id>coalesce((SELECT max(id) FROM practice_turns r WHERE r.sid=t.sid AND r.week=t.week AND r.side='reset'),0) ORDER BY id DESC`,
    w,
  );
  const byId = new Map(rows.map((r) => [r.sid, r]));
  return turns.map((t) => {
    const r = byId.get(t.sid);
    return {
      ...t,
      name: r?.name || t.sid,
      ...ayushReply(t.body, r?.pending?.[0] || "", r?.step || ""),
    };
  });
}

export async function analyzeReply(w: string, event: string, actor: string) {
  const report = await inbox(w);
  const t = report.data.find((x) => x.event === event);
  if (!report.aiEnabled || !t?.open || t.owner !== actor)
    throw Error("Inbox analysis unavailable.");
  const r = (await roster(w)).find((x) => x.id === t.snapshot)!;
  const source = await db
    .prepare("SELECT data FROM weekly_snapshots WHERE id=?")
    .get(t.snapshot);
  const notes = JSON.parse(String(source?.data)).notes;
  if (
    [notes, t.sid, ...t.name.split(/\s+/)].some(
      (x) => x && t.body.toLowerCase().includes(x.toLowerCase()),
    )
  )
    return { label: "Private details detected. Use local guidance." };
  await audit(w, actor, "Requested intent analysis · " + t.sid);
  return (
    (await classify(t.body, r.pending?.[0] || "", r.step, "")) || {
      label: "Use local guidance",
    }
  );
}
