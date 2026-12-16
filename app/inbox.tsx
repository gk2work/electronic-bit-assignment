"use client";
import { useEffect, useState } from "react";
import { RefreshCw, MessagesSquare, Clock3 } from "lucide-react";
import { integration } from "./integrations";
import { usePages } from "./use-pages";
import type { inbox, practiceInbox } from "../lib/whatsapp";
type Report = Awaited<ReturnType<typeof inbox>> & {
  practice: Awaited<ReturnType<typeof practiceInbox>>;
};
type Item = Report["data"][number];
export function InboxView({
  week,
  practice,
}: {
  week: string;
  practice: (sid: string) => void;
}) {
  const [report, set] = useState<Report>(),
    [demo, toggle] = useState(false),
    [search, find] = useState(""),
    [active, pick] = useState(""),
    [busy, lock] = useState(false),
    [notice, say] = useState("");
  useEffect(() => {
    let live = true;
    const poll = () =>
      integration(week, "inbox")
        .then((r) => {
          if (live) set(r);
        })
        .catch((e) => {
          if (live) say(e.message);
        });
    void poll();
    const id = setInterval(poll, 20000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [week]);
  async function run(
    action: string,
    event?: string,
    body?: string,
    phrase?: string,
  ) {
    lock(true);
    say("");
    try {
      const res = await integration(week, action, { event, body, phrase });
      set(action === "inbox" ? res : await integration(week, "inbox"));
      say(res.message || "");
    } catch (e) {
      say((e as Error).message);
    } finally {
      lock(false);
    }
  }
  const entries = demo ? report?.practice : report?.data;
  const filtered = (entries || []).filter((r) =>
    [r.name, r.sid, r.label, r.body]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const pages = usePages<Item | Report["practice"][number]>(
    filtered,
    String(demo) + search,
    8,
  );
  const selected =
    filtered.find((t) => ("event" in t ? t.event : String(t.id)) === active) ||
    pages.items[0];
  const m = report?.metrics;
  const reminders = usePages(report?.reminders || [], week, 6);
  return (
    <div className="stack connections inboxview">
      <div className="line">
        <div className="line">
          {["WhatsApp", "Practice"].map((label, i) => (
            <button
              key={label}
              className={demo === !!i ? "primary" : ""}
              onClick={() => {
                toggle(!!i);
                pick("");
                find("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <button disabled={busy} onClick={() => run("inbox")}>
          <RefreshCw />
          Refresh
        </button>
      </div>
      {notice && (
        <div className="warning" role="status">
          {notice}
        </div>
      )}
      {m && (
        <>
          <div className="imetrics">
            {(demo
              ? [
                  ["Simulated", m.simulated],
                  ["Practice replies", report.practice.length],
                  [
                    "Needs support",
                    report.practice.filter((t) => t.label === "Needs support")
                      .length,
                  ],
                ]
              : [
                  ["Submissions", m.submitted],
                  ["Delivered", m.delivered],
                  ["Read", m.read],
                  ["Responded", m.responded],
                  ["Failed", m.failed],
                ]
            ).map(([title, n]) => (
              <div className="card" key={title}>
                <small>{title}</small>
                <strong>{n}</strong>
              </div>
            ))}
          </div>
          <small>
            {demo
              ? "Practice only · active chats for the reporting week"
              : report.mode.toUpperCase() +
                " · Weekly submissions include failed attempts. Delivered includes read receipts. Responded counts students with matched replies."}
          </small>
          <div className="two">
            <section className="card stack">
              <h2>
                <MessagesSquare />
                Messages · {filtered.length}
              </h2>
              <input
                aria-label="Search messages"
                placeholder="Search student, intent or message"
                value={search}
                onChange={(e) => {
                  find(e.target.value);
                  pick("");
                }}
              />
              {pages.controls}
              {pages.items.map((t) => {
                const id = "event" in t ? t.event : String(t.id);
                return (
                  <button
                    className="ithread"
                    aria-pressed={t === selected}
                    key={id}
                    onClick={() => pick(id)}
                  >
                    <b>
                      {t.name} · {t.label}
                    </b>
                    <small>{t.body.slice(0, 90)}</small>
                  </button>
                );
              })}
              {!filtered.length && (
                <p>
                  {search
                    ? "No matching messages."
                    : demo
                      ? "Send a student reply in the WhatsApp simulator to see it here."
                      : "Matched messages will appear here. Check Integrations for unmatched replies."}
                </p>
              )}
            </section>
            <section className="card stack">
              {selected ? (
                <>
                  <h2>
                    {selected.name} · {selected.sid}
                  </h2>
                  <small>
                    {new Date(
                      "event" in selected ? selected.received : selected.at,
                    ).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}{" "}
                    · {selected.label}
                  </small>
                  <p className="incoming">{selected.body}</p>
                  <small>{selected.advice}</small>
                  {"event" in selected ? (
                    <Answer
                      key={selected.event}
                      week={week}
                      ai={report.aiEnabled}
                      item={selected}
                      busy={busy}
                      run={run}
                    />
                  ) : (
                    <>
                      <p>{selected.suggestion}</p>
                      <button onClick={() => practice(selected.sid)}>
                        Open practice chat
                      </button>
                    </>
                  )}
                </>
              ) : (
                <>
                  <h2>Review a conversation</h2>
                  <p>
                    Choose a message to review intent, a suggested response and
                    next steps. Ayush controls every live reply.
                  </p>
                  {!demo && (
                    <button onClick={() => toggle(true)}>
                      Explore practice replies
                    </button>
                  )}
                </>
              )}
            </section>
          </div>
          {!demo && (
            <section className="card stack">
              <h2>
                <Clock3 />
                Follow-ups · {report.reminders.length}
              </h2>
              <small>
                Review at 24 and 48 hours. Escalate to a mentor after 72 hours.
                No automatic sends.
              </small>
              {reminders.controls}
              {reminders.items.map((r) => (
                <article key={r.sid}>
                  <b>
                    {r.name} · {r.stage}h
                  </b>
                  <p>{r.body}</p>
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
function Answer({
  week,
  ai,
  item,
  busy,
  run,
}: {
  week: string;
  ai: boolean;
  item: Item;
  busy: boolean;
  run: (a: string, e: string, b?: string, p?: string) => Promise<void>;
}) {
  const [analysis, show] = useState<{ label: string; suggestion?: string }>();
  const [body, edit] = useState(item.suggestion),
    [phrase, type] = useState("");
  return (
    <>
      <small>
        {item.mask} · {item.owner || "Unassigned"}
      </small>
      <div className="line">
        {!item.owner && (
          <button disabled={busy} onClick={() => run("take", item.event)}>
            Take over
          </button>
        )}
        <button disabled={busy} onClick={() => run("mentor", item.event)}>
          Escalate to mentor
        </button>
      </div>
      {item.result ? (
        <p>
          {item.answer} · {item.result}
        </p>
      ) : item.open && item.owner ? (
        <>
          {ai && (
            <>
              <small>
                Analyze shares this reply with NVIDIA. Use only with permission
                and without private information.
              </small>
              <button
                disabled={busy}
                onClick={async () => {
                  try {
                    show(
                      await integration(week, "analyze", {
                        event: item.event,
                        phrase: "ANALYZE",
                      }),
                    );
                  } catch {
                    show({ label: "Analysis unavailable" });
                  }
                }}
              >
                Analyze reply with Nemotron
              </button>
              {analysis && (
                <>
                  <strong>{analysis.label}</strong>
                  {analysis.suggestion && (
                    <>
                      <p>{analysis.suggestion}</p>
                      <button
                        onClick={() => {
                          edit(analysis.suggestion!);
                          type("");
                        }}
                      >
                        Use suggestion
                      </button>
                    </>
                  )}
                </>
              )}
            </>
          )}
          <textarea
            rows={5}
            aria-label="Founder reply"
            value={body}
            onChange={(e) => {
              edit(e.target.value);
              type("");
            }}
          />
          <input
            placeholder="Type SEND REPLY"
            value={phrase}
            onChange={(e) => type(e.target.value)}
          />
          <button
            className="primary"
            disabled={busy || phrase !== "SEND REPLY" || !body.trim()}
            onClick={() => run("reply", item.event, body, phrase)}
          >
            Send live WhatsApp reply
          </button>
        </>
      ) : (
        <>
          <p>{item.suggestion}</p>
          <small>
            {item.open
              ? "Take over to edit and send."
              : "Reply unavailable. Check the 24-hour window, consent and provider settings."}
          </small>
        </>
      )}
    </>
  );
}
