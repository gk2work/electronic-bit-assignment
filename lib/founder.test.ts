import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { interpret } from "./conversation";
import { DatabaseSync } from "node:sqlite";

const dir = mkdtempSync(join(tmpdir(), "eb-founder-"));
process.env.EB_AUTH_DIR = dir;
process.env.EB_DB = ":memory:";
const week = "2026-12-14";
const origin = "http://127.0.0.1:3000";
function req(path: string, cookie = "", body?: string | FormData) {
  return new NextRequest(origin + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      origin,
      host: "127.0.0.1:3000",
      "x-electronicbit": "workspace",
      cookie,
    },
    body,
  });
}
test("founder-only APIs, first activation, audit identity, expiry and logout", async () => {
  const auth = await import("../app/api/session/route");
  const api = await import("../app/api/workspace/route");
  const file = join(dir, "setup-code.txt");
  assert.equal((await api.GET(req("workspace?contacts=1"))).status, 401);
  assert.equal(
    (await api.POST(req("workspace", "", new FormData()))).status,
    401,
  );
  assert.equal((await (await auth.GET(req("session"))).json()).setup, true);
  const password = randomBytes(24).toString("hex");
  const code = readFileSync(file, "utf8").trim();
  async function login(pass: string, c = "") {
    return auth.POST(
      req("session", "", JSON.stringify({ password: pass, code: c })),
    );
  }
  assert.equal((await login(password, "invalid")).status, 401);
  const activation = await login(password, code);
  assert.equal(activation.status, 200);
  assert.ok(!existsSync(file));
  assert.match(activation.headers.get("set-cookie")!, /HttpOnly/);
  const cookie = activation.headers.get("set-cookie")!.split(";")[0];
  assert.deepEqual(
    (await (await auth.GET(req("session", cookie))).json()).user,
    { name: "Ayush Malpani", role: "Founder" },
  );
  const fd = new FormData();
  fd.set("action", "create");
  fd.set("value", JSON.stringify({ name: "Test", sid: "TEST" }));
  fd.set("week", week);
  fd.set("who", "Someone else");
  assert.equal((await api.POST(req("workspace", cookie, fd))).status, 200);
  const response = await (
    await api.GET(req("workspace?week=" + week, cookie))
  ).json();
  assert.equal(response.events[0].actor, "Ayush Malpani");
  const other = req("workspace?contacts=1", cookie);
  other.headers.set("origin", "https://example.com");
  assert.equal((await api.GET(other)).status, 403);
  await auth.POST(req("session", cookie, JSON.stringify({ action: "logout" })));
  assert.equal(
    (await api.GET(req("workspace?contacts=1", cookie))).status,
    401,
  );
  assert.equal((await login("incorrect", code)).status, 401);
  const second = (await login(password)).headers
    .get("set-cookie")!
    .split(";")[0];
  const db = new DatabaseSync(join(dir, "founder.sqlite"));
  db.exec("UPDATE sessions SET expires=0");
  db.close();
  assert.equal(
    (await api.GET(req("workspace?contacts=1", second))).status,
    401,
  );
  rmSync(dir, { recursive: true, force: true });
});
test("rehearsal is isolated by student, week and revision and stops on opt-out", async () => {
  const store = await import("./store");
  const sid = "PRACTICE";
  await store.updateContact(week, "Ayush Malpani", "create", {
    name: "Learner",
    sid,
  });
  const before = await store.workspace(week);
  const original = await store.practice(sid, week);
  const first = {
    action: "send",
    body: original.draft,
    last: 0,
    rev: 0,
    choice: "Needs help",
  };
  const started = await store.rehearse(sid, week, first);
  assert.equal(started.turns.length, 2);
  assert.equal(interpret(started.turns[1].body).label, "Needs support");
  await assert.rejects(async () => await store.rehearse(sid, week, first));
  assert.equal((await store.practice(sid, "2026-12-21")).turns.length, 0);
  const stopped = await store.rehearse(sid, week, {
    action: "reply",
    body: "STOP",
    last: started.turns[1].id,
    rev: 0,
  });
  await assert.rejects(
    async () =>
      await store.rehearse(sid, week, { ...first, last: stopped.turns[2].id }),
  );
  assert.equal(
    (
      await store.rehearse(sid, week, {
        action: "reset",
        last: stopped.turns[2].id,
        rev: 0,
      })
    ).turns.length,
    0,
  );
  assert.deepEqual(await store.workspace(week), before);
  assert.equal(
    (await store.contacts()).find((c) => c.sid === sid)?.consent,
    "unknown",
  );
  assert.equal(
    (
      await store.rehearse(sid, week, { ...first, choice: "No reply" })
    ).turns.at(-1)?.side,
    "system",
  );
});
test("student response signals", () => {
  for (const [body, label] of [
    ["I am busy", "Needs more time"],
    ["I don’t understand", "Needs support"],
    ["Stop sending me messages", "Opt-out request"],
    ["what is next?", "Question"],
    ["Thanks, got it", "Acknowledged"],
    ["I am not interested", "Wants to pause"],
    ["...", "Unclear"],
    ["I finished", "Reports completion"],
  ])
    assert.equal(interpret(body).label, label);
});
