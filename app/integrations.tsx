"use client";
import { useEffect, useState } from "react";
import { Database, BrainCircuit, MessageCircle, RefreshCw } from "lucide-react";
import type { Student, Preview } from "../lib/types";
import { usePages } from "./use-pages";
type Status = {
  storage: string;
  source: string;
  scheduled: boolean;
  last: { state: string; week: string } | null;
  ai: { available: boolean; model: string };
  wa: {
    mode: string;
    template: string;
    language: string;
    missing: string[];
    sender: string;
    test: string;
  };
  outbox: {
    sid: string;
    state: string;
    tries: number;
    due: number;
    updated: number;
  }[];
  inbox: { sid: string; status: string; body: string; at: number }[];
};
type Confirmation = {
  token: string;
  identity: string;
  mode: string;
  mask: string;
  confirm: string;
  text: string;
};
export async function integration(
  week: string,
  action: string,
  extra: object = {},
) {
  const res = await fetch("/api/integrations", {
    method: "POST",
    cache: "no-store",
    headers: {
      "x-electronicbit": "workspace",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ week, action, ...extra }),
  });
  if (res.status === 401) window.dispatchEvent(new Event("eb-logout"));
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Integration failed.");
  return data;
}
const when = (ms: number) =>
  new Date(ms).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
export function Integrations({
  week,
  students,
  refresh,
}: {
  week: string;
  students: Student[];
  refresh: () => Promise<void>;
}) {
  const [status, set] = useState<Status>(),
    [notice, report] = useState(""),
    [busy, lock] = useState(false),
    [batch, preview] = useState<{ digest: string; plan: Preview[] }>(),
    [selection, select] = useState(""),
    [confirmation, prepare] = useState<Confirmation>(),
    [phrase, type] = useState("");
  const plans = usePages(batch?.plan || [], batch?.digest || "", 10);
  const outbox = usePages(status?.outbox || [], week, 10);
  const load = () => integration(week, "status").then(set);
  useEffect(() => {
    void load().catch((e) => report(e.message));
  }, [week]);
  const token = status?.wa.mode === "sandbox" ? "sandbox" : selection;
  async function run(action: string) {
    if (busy) return;
    report("");
    lock(true);
    try {
      const result = await integration(week, action, {
        token,
        digest: batch?.digest,
        confirm: confirmation?.confirm,
        phrase,
      });
      if (action === "preview") preview(result);
      if (action === "sync") {
        preview(undefined);
        await refresh();
      }
      if (action === "prepare") {
        prepare({ ...result, token });
        type("");
      }
      if (action === "send") {
        prepare(undefined);
        type("");
        await refresh();
      }
      if (action === "status") set(result);
      else await load();
      report(result.message || "");
    } catch (e) {
      report((e as Error).message);
      prepare(undefined);
    } finally {
      lock(false);
    }
  }
  const demo = status?.source === "demo";
  return (
    <div className="stack connections">
      <div className="line">
        <small>
          Configure server values in .env.local and restart. Secret values stay
          on the server.
        </small>
        <button disabled={busy} onClick={() => run("status")}>
          <RefreshCw />
          Refresh
        </button>
      </div>
      {notice && (
        <div role="status" className="warning">
          {notice}
        </div>
      )}
      {status && (
        <>
          <div className="two">
            <section className="card stack">
              <h2>
                <Database />
                ElectronicBit data
              </h2>
              <small>CRM storage · {status.storage}</small>
              <b>
                {status.source} · Weekly schedule{" "}
                {status.scheduled ? "enabled" : "off"}
              </b>
              <p>
                {status.last
                  ? "Last run · " + status.last.week + " · " + status.last.state
                  : "Scheduled imports create drafts for the previous week. No automatic sends."}
              </p>
              <button
                disabled={busy || !["postgres", "rest"].includes(status.source)}
                onClick={() => run("preview")}
              >
                Preview source week
              </button>
            </section>
            <section className="card stack">
              <h2>
                <BrainCircuit />
                NVIDIA Nemotron
              </h2>
              <b>{status.ai.available ? "Key configured" : "Offline mode"}</b>
              <small>{status.ai.model}</small>
              <p>
                Use draft review for an alternative tone or enable intent
                classification in practice.
              </p>
              <button
                disabled={!status.ai.available || busy}
                onClick={() => run("ai-test")}
              >
                Test with fictional text
              </button>
            </section>
          </div>
          {batch && (
            <section className="card stack">
              <h2>
                {batch.plan.length} source records ·{" "}
                {batch.plan.filter((r) => r.change !== "Unchanged").length}{" "}
                changes
              </h2>
              {plans.controls}
              {plans.items.map((r) => (
                <div className="line" key={r.sid}>
                  <b>
                    {r.sid} · {r.name}
                  </b>
                  <small>
                    {r.mask} · {r.issues.join(" · ")}
                  </small>
                  {r.change}
                </div>
              ))}
              <button
                className="primary"
                disabled={busy}
                onClick={() => run("sync")}
              >
                Confirm draft import
              </button>
            </section>
          )}
          <section className="card stack">
            <h2>
              <MessageCircle />
              WhatsApp Cloud API · {status.wa.mode.toUpperCase()}
            </h2>
            {status.wa.mode === "off" ? (
              <p>
                {demo
                  ? "External connections are disabled in the synthetic demo."
                  : "Live sending is disabled. " +
                    (status.wa.missing.length
                      ? "Missing settings · " + status.wa.missing.join(", ")
                      : "Check mode, sender, template and source configuration.")}
              </p>
            ) : (
              <>
                <div className="warning">
                  This panel sends real WhatsApp messages. The simulator and
                  bulk dispatch remain local. Sender ending {status.wa.sender} ·{" "}
                  {status.wa.template} · {status.wa.language}
                </div>
                {status.wa.mode === "live" ? (
                  <select
                    disabled={busy}
                    value={selection}
                    onChange={(e) => {
                      select(e.target.value);
                      prepare(undefined);
                    }}
                  >
                    <option value="">
                      Choose an approved production record
                    </option>
                    {students
                      .filter((r) => r.review === "approved")
                      .map((r) => (
                        <option key={r.token} value={r.token}>
                          {r.sid} · {r.name} · {r.mask} · v{r.rev}
                        </option>
                      ))}
                  </select>
                ) : (
                  <p>
                    Sandbox uses a fictional message and the configured test
                    number ending {status.wa.test} only.
                  </p>
                )}
                <button
                  disabled={busy || !token}
                  onClick={() => run("prepare")}
                >
                  Check eligibility and preview
                </button>
                {confirmation && (
                  <>
                    <strong>
                      {confirmation.mode.toUpperCase()} ·{" "}
                      {confirmation.identity} · {confirmation.mask}
                    </strong>
                    <p>{confirmation.text}</p>
                    <label>
                      Type SEND WHATSAPP to authorize this submission{" "}
                      <input
                        value={phrase}
                        autoComplete="off"
                        onChange={(e) => type(e.target.value)}
                      />
                    </label>
                    <button
                      className="primary"
                      disabled={
                        busy ||
                        phrase !== "SEND WHATSAPP" ||
                        confirmation.token !== token
                      }
                      onClick={() => run("send")}
                    >
                      Send actual WhatsApp message
                    </button>
                  </>
                )}
              </>
            )}
            <small>
              Webhook path · /api/whatsapp/webhook · Expose only this route
              through HTTPS.
            </small>
          </section>
          <div className="two">
            <section className="card">
              <h2>Provider receipts · {status.outbox.length}</h2>
              {outbox.controls}
              {outbox.items.map((r) => (
                <article key={r.sid}>
                  <b>
                    {r.sid} · {r.state}
                  </b>
                  <small>
                    {when(r.updated)} · {r.tries} attempts
                  </small>
                  {r.state === "retry" && <p>Retry after {when(r.due)}</p>}
                </article>
              ))}
              {!status.outbox.length && (
                <p>No provider submissions for this week.</p>
              )}
            </section>
            <section className="card">
              <h2>Latest inbound messages · all weeks</h2>
              {status.inbox.map((r, i) => (
                <article key={i}>
                  <b>
                    {r.sid} · {r.status}
                  </b>
                  <p>{r.body}</p>
                  <small>{when(r.at)}</small>
                </article>
              ))}
              {!status.inbox.length && <p>No verified incoming messages.</p>}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
