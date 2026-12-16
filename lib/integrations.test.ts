import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
const w = "2026-12-14",
  actor = "Ayush Malpani";
const row = {
  week_start: w,
  student_id: "SOURCE-01",
  student_name: "Fictional",
  whatsapp_number: "9876543210",
  track_or_role: "RTL",
  roadmap_stage: "Base",
  completed_modules_this_week: "Logic",
  pending_modules_this_week: "FIFO",
  next_roadmap_step: "Try the example",
  progress_status: "On Track",
  notes_for_mentor: "Private",
  consent_state: "opted_in",
  consent_source: "ticket",
  consent_at: "2025-01-01T00:00:00Z",
  phone_verified: true,
};
let store: typeof import("./store"),
  source: typeof import("./source"),
  wa: typeof import("./whatsapp"),
  ai: typeof import("./nemotron");
let sent = 0,
  answer = "STEADY",
  response = 200,
  body = "",
  aiInput = "";
const real = global.fetch;
before(async () => {
  Object.assign(process.env, {
    EB_DB: ":memory:",
    EB_AUTO_SYNC: "1",
    EB_SYNTHETIC: "0",
    EB_SOURCE: "rest",
    EB_SOURCE_ID: "example",
    EB_API_URL: "https://example.invalid",
    EB_API_TOKEN: "fake",
    EB_FIELD_MAP: "{}",
    EB_SCHEDULE_HOUR: "9",
    WA_MODE: "live",
    WA_LIVE_CONFIRM: "ENABLE_FOUNDER_SEND",
    WA_TOKEN: "fake",
    WA_PHONE_NUMBER_ID: "123",
    WA_GRAPH_VERSION: "v23.0",
    WA_TEMPLATE: "weekly",
    WA_LANGUAGE: "en",
    WA_APP_SECRET: "dummy",
    WA_VERIFY_TOKEN: "dummy",
    NVIDIA_API_KEY: "dummy",
    EB_AI: "on",
  });
  global.fetch = async (url, init) => {
    const u = new URL(String(url));
    if (u.hostname === "example.invalid")
      return Response.json(
        u.searchParams.has("cursor")
          ? { rows: [row] }
          : { rows: [], next_cursor: "page2" },
      );
    if (u.hostname === "integrate.api.nvidia.com") {
      aiInput = String(init?.body);
      return Response.json({ choices: [{ message: { content: answer } }] });
    }
    assert.equal(u.hostname, "graph.facebook.com");
    sent++;
    body = String(init?.body);
    return Response.json(
      {
        messages: [
          {
            id:
              JSON.parse(body).type === "text" ? "wamid.answer" : "wamid.test",
          },
        ],
      },
      { status: response, headers: { "retry-after": "30" } },
    );
  };
  store = await import("./store");
  source = await import("./source");
  wa = await import("./whatsapp");
  ai = await import("./nemotron");
});
after(() => {
  global.fetch = real;
});
test("weekly IST schedule, cursor pagination and stable imports", async () => {
  assert.equal(source.dueWeek(new Date("2026-12-21T03:29Z")), null);
  const now = new Date("2026-12-21T03:30Z");
  assert.equal(source.dueWeek(now), w);
  assert.throws(() => source.convert(w, [row, row], "test"));
  const data = await source.readSource(w);
  await store.ingest(w, data.entries, "excel", actor);
  assert.equal(
    (await store.preview(w, data.entries, data.origin))[0].change,
    "Update",
  );
  let runs = 0;
  const load = async () => {
    runs++;
    return data;
  };
  await Promise.all([source.scheduled(now, load), source.scheduled(now, load)]);
  assert.equal(runs, 1);
  assert.equal((await source.lastRun())?.state, "complete");
  assert.equal(await source.sync(w, data, actor), 0);
  assert.equal(sent, 0);
});
test("AI uses whitelisted copy and anonymous progress flags", async () => {
  const p = (await (await store.sources(w)).get(row.student_id))!;
  const result = await ai.personalize(p);
  assert.ok(result.ai);
  assert.match(result.body, /Logic/);
  assert.match(result.body, /Try the example/);
  assert.doesNotMatch(aiInput, /Private|Fictional|9876543210|SOURCE-01/);
  const recurring = await ai.personalize(p, p);
  assert.match(recurring.body, /last week/);
  assert.doesNotMatch(aiInput, /Fictional|Private|FIFO|Logic/);
  answer = "Invented text";
  assert.equal((await ai.personalize(p)).ai, false);
  assert.equal(await ai.classify("stop", "", "", ""), null);
});
test("approved revision, opt-in recheck, duplicate exclusion and signed callbacks", async () => {
  const token = (await store.roster(w))[0].token;
  await assert.rejects(wa.prepareWA(w, token), /approval/);
  await store.review(w, actor, [token], "approve", "");
  await assert.rejects(wa.prepareWA(w, token), /opt-in/);
  await store.review(w, actor, [token], "opted_in", "evidence");
  const plan = await wa.prepareWA(w, token);
  row.consent_state = "opted_out";
  await assert.rejects(wa.sendWA(w, token, plan.confirm, actor), /opt-in/);
  row.consent_state = "opted_in";
  await assert.rejects(wa.sendWA(w, token, "stale", actor), /expired/);
  assert.equal(sent, 0);
  const results = await Promise.allSettled(
    [1, 2].map(() => wa.sendWA(w, token, plan.confirm, actor)),
  );
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(sent, 1);
  assert.equal(JSON.parse(body).type, "template");
  assert.equal((await wa.providerHistory(w)).outbox[0].state, "accepted");
  async function event(status: string, msg = "STOP") {
    const bytes = Buffer.from(
      JSON.stringify({
        object: "whatsapp_business_account",
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: "123" },
                  statuses: [
                    {
                      id:
                        JSON.parse(body).type === "text"
                          ? "wamid.answer"
                          : "wamid.test",
                      status,
                    },
                  ],
                  messages: [
                    {
                      id: "wamid.in" + msg,
                      timestamp: String(Math.floor(Date.now() / 1000)),
                      from: "91" + row.whatsapp_number,
                      text: { body: msg },
                    },
                  ],
                },
              },
            ],
          },
        ],
      }),
    );
    assert.equal(await wa.webhook(bytes, "sha256=" + "0".repeat(64)), false);
    assert.ok(
      await wa.webhook(
        bytes,
        "sha256=" + createHmac("sha256", "dummy").update(bytes).digest("hex"),
      ),
    );
  }
  await store.run("UPDATE wa_outbox SET state='delivered'");
  const now = Date.now();
  for (const hours of [25, 49, 73]) {
    await wa.followups(now + hours * 3600000);
    assert.equal((await wa.inbox(w)).reminders[0].stage, hours - 1);
  }
  await event("read", "I need help");
  const report = await wa.inbox(w);
  assert.equal(report.reminders.length, 0);
  assert.equal(report.metrics.responded, 1);
  assert.equal(report.data[0].label, "Needs support");
  const key = report.data[0].event;
  await assert.rejects(wa.reply(w, key, "Try one example", actor), /Take over/);
  await wa.manage(w, key, actor, "take");
  process.env.EB_INBOX_AI = "0";
  await assert.rejects(wa.analyzeReply(w, key, actor));
  process.env.EB_INBOX_AI = "1";
  answer = "SUPPORT";
  assert.equal((await wa.analyzeReply(w, key, actor)).label, "Needs support");
  assert.doesNotMatch(aiInput, /Fictional|SOURCE-01|Private|9876543210/);
  process.env.EB_INBOX_AI = "0";
  await store.run("UPDATE wa_attempts SET at=0");
  assert.equal(await wa.reply(w, key, "Try one example", actor), "accepted");
  assert.equal(JSON.parse(body).type, "text");
  await assert.rejects(wa.reply(w, key, "Again", actor));
  await store.run("UPDATE wa_answers SET at=0");
  await event("read");
  await event("delivered");
  assert.equal((await wa.providerHistory(w)).outbox[0].state, "read");
  assert.equal((await wa.providerHistory(w)).inbox.length, 2);
  await assert.rejects(wa.prepareWA(w, token), /opt-in/);
});
test("sandbox isolation, throttling and ambiguous outcomes", async () => {
  Object.assign(process.env, {
    WA_MODE: "sandbox",
    WA_TEST_TO: "+91" + row.whatsapp_number,
  });
  await assert.rejects(wa.prepareWA(w, "sandbox"), /blocked/);
  process.env.WA_TEST_TO = "+919999999999";
  const plan = await wa.prepareWA(w, "sandbox");
  await store.db.exec("UPDATE wa_attempts SET at=0");
  response = 429;
  assert.equal(await wa.sendWA(w, "sandbox", plan.confirm, actor), "retry");
  assert.doesNotMatch(body, /Fictional|9876543210/);
  await assert.rejects(wa.prepareWA(w, "sandbox"), /waiting/);
  await store.db.exec(
    "UPDATE wa_outbox SET due=0; UPDATE wa_attempts SET at=0",
  );
  response = 503;
  assert.equal(await wa.sendWA(w, "sandbox", plan.confirm, actor), "reconcile");
  await assert.rejects(wa.prepareWA(w, "sandbox"), /reconciliation/);
});
