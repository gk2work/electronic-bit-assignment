"use client";
import { useEffect, useRef, useState } from "react";
import {
  Search,
  MessageCircle,
  ShieldCheck,
  CheckCheck,
  Send,
  RotateCcw,
  ArrowDownLeft,
  Lightbulb,
  ChevronDown,
  FileText,
  ArrowLeft,
} from "lucide-react";
import type { Contact } from "../lib/types";
import {
  ayushReply,
  scenarioText,
  silenceStage,
  scenarios,
  type Turn,
} from "../lib/conversation";
type Session = {
  inferred?: ReturnType<typeof ayushReply>;
  draft: string;
  rev: number;
  review: string;
  topic: string;
  step: string;
  blocked: boolean;
  turns: Turn[];
};
type Props = {
  week: string;
  contacts: Contact[];
  selected: string;
  choose: (sid: string) => void;
  request: (url: string, body?: FormData) => Promise<Session>;
  profile: (r: Contact) => void;
};
const initials = (r: Contact) =>
  (r.name || r.sid)
    .split(/\s+/)
    .slice(0, 2)
    .map((t) => t[0])
    .join("")
    .toUpperCase();
export function Chat({
  week,
  contacts,
  selected,
  choose,
  request,
  profile,
}: Props) {
  const [q, search] = useState(""),
    [limit, more] = useState(40),
    [browse, toggle] = useState(false);
  const visible = contacts.filter((r) =>
    [r.sid, r.name, r.role].join(" ").toLowerCase().includes(q.toLowerCase()),
  );
  const r = contacts.find((c) => c.sid === selected) || contacts[0];
  if (!r)
    return (
      <div className="card">
        Add a contact or import a workbook to start a practice conversation.
      </div>
    );
  return (
    <div className={"chatdesk card " + (browse ? "browse" : "")}>
      <section className="chatlist">
        <div className="line">
          <h2>Students</h2>
          <small>{visible.length}</small>
        </div>
        <label className="search">
          <Search />
          <input
            placeholder="Find a student"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              more(40);
            }}
          />
        </label>
        <div>
          {visible.slice(0, limit).map((c) => (
            <button
              key={c.sid}
              className={r.sid === c.sid ? "picked" : ""}
              onClick={() => {
                choose(c.sid);
                toggle(false);
              }}
            >
              <span className="face">{initials(c)}</span>
              <span>
                {c.name || c.sid}
                <small>
                  {c.sid} · {c.week === week ? c.progress : "Practice"}
                </small>
              </span>
            </button>
          ))}
          {visible.length > limit && (
            <button onClick={() => more(limit + 40)}>
              More students <ChevronDown />
            </button>
          )}
          {!visible.length && <p>No matches</p>}
        </div>
      </section>
      <Conversation
        key={JSON.stringify([week, r.sid])}
        week={week}
        r={r}
        request={request}
        back={() => toggle(true)}
        profile={() => profile(r)}
      />
    </div>
  );
}
function Conversation({
  week,
  r,
  request,
  back,
  profile,
}: {
  week: string;
  r: Contact;
  request: Props["request"];
  back: () => void;
  profile: () => void;
}) {
  const [session, set] = useState<Session>(),
    [body, write] = useState(""),
    [reply, respond] = useState(""),
    [choice, pick] = useState<string>("Custom reply"),
    [ai, useAI] = useState(false),
    [auto, setAuto] = useState(true),
    [busy, lock] = useState(false),
    [typing, animate] = useState(false),
    [error, report] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const turns = session?.turns || [],
    last = turns.at(-1),
    inbound = turns.findLast((t) => t.side === "student");
  const stage = silenceStage(turns);
  const result =
    inbound && session
      ? (session.inferred ??
        ayushReply(
          inbound.body,
          session.topic,
          session.step,
          turns.findLast((t) => t.side === "founder" && t.id < inbound.id)
            ?.body,
        ))
      : null;
  function selectChoice(k: string) {
    pick(k);
    respond(
      k === "Custom reply" || k === "No reply"
        ? ""
        : scenarioText(k, session?.topic || "", session?.step || ""),
    );
  }
  const stopped = session?.blocked || result?.label === "Opt-out request";
  const disabled = !session || busy || typing || !!stopped;
  useEffect(() => {
    let live = true;
    request("?week=" + week + "&practice=" + encodeURIComponent(r.sid))
      .then((d) => {
        if (live) {
          set(d);
          write(d.turns.length ? "" : d.draft);
        }
      })
      .catch((e) => report(e.message));
    return () => {
      live = false;
    };
  }, [week, r.sid, request]);
  useEffect(() => {
    const el = scroll.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [session, typing]);
  useEffect(() => {
    if (typing) {
      const t = setTimeout(() => animate(false), 1150);
      return () => clearTimeout(t);
    }
  }, [typing]);
  async function submit(action: string) {
    if (!session || busy || typing) return;
    report("");
    lock(true);
    const form = new FormData();
    form.set("action", "practice");
    form.set("sid", r.sid);
    form.set("week", week);
    form.set(
      "value",
      JSON.stringify({
        action,
        body: action === "reply" ? reply : action === "send" ? body : "",
        choice: action === "reply" ? choice : "Custom reply",
        auto,
        ai,
        last: last?.id || 0,
        rev: session.rev,
      }),
    );
    try {
      const next = await request("", form);
      if (action === "reply" && next.turns.at(-1)?.side === "founder")
        animate(true);
      set(next);
      if (action === "send" || action === "reset")
        write(action === "reset" ? next.draft : "");
      if (action !== "send") selectChoice("Custom reply");
    } catch (e) {
      report((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <section className="chatroom">
        <div className="chathead">
          <button
            className="chatback"
            aria-label="Choose student"
            onClick={back}
          >
            <ArrowLeft />
          </button>
          <button className="chatperson" onClick={profile}>
            <span className="face">{initials(r)}</span>
            <span>
              {r.name || r.sid}
              <small>
                {typing ? "Ayush is typing…" : r.sid + " · " + r.mask}
              </small>
            </span>
          </button>
          <button
            disabled={!last || busy || typing}
            onClick={() => submit("reset")}
            title="Start a fresh practice thread"
          >
            <RotateCcw />
            New chat
          </button>
        </div>
        <div className="messages" ref={scroll} aria-live="polite">
          <div className="practice">
            <ShieldCheck />
            Practice only · No WhatsApp connection
          </div>
          {!last && session && (
            <div className="startchat">
              <MessageCircle />
              <h3>Try a conversation</h3>
              <p>
                {session.rev
                  ? "Your weekly draft is in the composer."
                  : "There is no report for this week. Start with a greeting."}{" "}
                Send the first message, then reply as the student.
              </p>
            </div>
          )}
          {turns.map((t, i) =>
            typing && i === turns.length - 1 ? (
              <div key={t.id} className="msg founder">
                Ayush is typing…
              </div>
            ) : (
              <div key={t.id} className={"msg " + t.side}>
                <b>
                  {t.side === "student"
                    ? "Simulated student"
                    : t.side === "founder"
                      ? "Ayush · Practice"
                      : "Scenario"}
                </b>
                {t.body}
                <small>
                  {new Date(t.at).toLocaleTimeString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                  {t.side === "founder" && <CheckCheck />}
                </small>
              </div>
            ),
          )}
        </div>
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
        {stopped && !typing ? (
          <div className="warning">
            {session?.blocked
              ? "This student is opted out. Messaging is blocked."
              : "Simulated opt-out. Start a new practice chat to try another scenario."}
          </div>
        ) : (
          <form
            className="compose"
            onSubmit={(e) => {
              e.preventDefault();
              submit("send");
            }}
          >
            <div className="line">
              <button
                type="button"
                disabled={!session || disabled}
                onClick={() => write(session!.draft)}
              >
                <FileText />
                {session?.rev ? "Load draft v" + session.rev : "Use greeting"}
              </button>
              <small>Ayush · {session?.review} · Practice</small>
            </div>
            <div>
              <textarea
                aria-label="Founder message"
                disabled={disabled}
                maxLength={4000}
                rows={last ? 2 : 5}
                value={body}
                onChange={(e) => write(e.target.value)}
                placeholder="Write a practice message…"
              />
              <button
                disabled={disabled || !body.trim()}
                aria-label="Simulate send"
                title="Simulate send"
              >
                <Send />
              </button>
            </div>
          </form>
        )}
      </section>
      <section className="scenario">
        <div className="line">
          <h2>Student response</h2>
          <ArrowDownLeft />
        </div>
        <p>
          {!last
            ? "Send Ayush’s first message to start."
            : "Choose an example or type your own reply as " +
              (r.name.split(" ")[0] || "the student") +
              "."}
        </p>
        <div
          className="replychoices"
          role="group"
          aria-label="Student scenarios"
        >
          {scenarios.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={choice === k}
              disabled={
                disabled ||
                (k === "No reply" &&
                  (last?.side !== "founder" || stage !== null))
              }
              onClick={() => selectChoice(k)}
            >
              {k}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit("reply");
          }}
        >
          {choice !== "No reply" ? (
            <textarea
              aria-label="Student reply"
              value={reply}
              disabled={disabled}
              onChange={(e) => {
                respond(e.target.value);
                pick("Custom reply");
              }}
              placeholder="Write as the student…"
              maxLength={4000}
            />
          ) : (
            <p>Leave the message unanswered and practice a later follow-up.</p>
          )}
          <label className="autoanswer">
            <input
              type="checkbox"
              checked={auto}
              disabled={disabled}
              onChange={(e) => setAuto(e.target.checked)}
            />
            Ayush replies automatically
          </label>
          <label className="autoanswer">
            <input
              type="checkbox"
              checked={ai}
              disabled={disabled}
              onChange={(e) => useAI(e.target.checked)}
            />
            Use Nemotron for intent
          </label>
          {ai && (
            <small>
              Shares this simulated reply with NVIDIA. Use fictional text only.
              Omit contact details and private notes.
            </small>
          )}
          <button
            className="speak"
            disabled={
              disabled || !last || (choice !== "No reply" && !reply.trim())
            }
          >
            <MessageCircle />
            {choice === "No reply" ? "Simulate no reply" : "Send as student"}
          </button>
        </form>
        {stage !== null && (
          <div className="silence">
            <strong>No reply · {stage}h simulated</strong>
            <p>
              {stage === 72
                ? "Review the conversation before further outreach."
                : "Advance time to practice a follow-up, or send a student reply above."}
            </p>
            {stage < 72 && (
              <button disabled={disabled} onClick={() => submit("advance")}>
                Advance to {stage + 24}h
              </button>
            )}
          </div>
        )}
        <div className="insight">
          <h3>
            <Lightbulb />
            {session?.inferred ? "Nemotron intent" : "Local intent"}
          </h3>
          {typing ? (
            <p>Ayush is composing a practice response…</p>
          ) : stage !== null ? (
            <p>No response. There is no evidence of intent.</p>
          ) : result ? (
            <>
              <strong>{result.label}</strong>
              <p>{result.advice}</p>
              {result.suggestion && last?.side === "student" && !stopped && (
                <>
                  <blockquote>{result.suggestion}</blockquote>
                  <button onClick={() => write(result.suggestion)}>
                    Use suggested reply
                  </button>
                </>
              )}
            </>
          ) : (
            <p>Simulate a reply to see a possible intent and next step.</p>
          )}
        </div>
        <small>
          Simulated replies are fictional and never change student records or
          consent.
        </small>
      </section>
    </>
  );
}
