"use client";
import { CRM, QuickFind, ContactDrawer } from "./crm";
import { type Contact, type ContactUpdate, istToday } from "../lib/types";
import {
  ContactRound,
  Columns3,
  CalendarClock,
  Bell,
  Command,
  PanelLeft,
  CircuitBoard,
} from "lucide-react";
import { Integrations, integration } from "./integrations";
import { Plug, BrainCircuit } from "lucide-react";
import { InboxView } from "./inbox";
import { Chat } from "./chat";
import { signOut } from "./founder";
import { MessagesSquare, LogOut } from "lucide-react";
import { usePages } from "./use-pages";
import { useEffect, useState, useRef } from "react";
import {
  LayoutDashboard,
  UsersRound,
  MessageSquareText,
  ClipboardCheck,
  History,
  UploadCloud,
  Settings2,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  CalendarDays,
  FlaskConical,
  ArrowUpRight,
  Check,
  CheckCheck,
  BookOpen,
  Clock3,
  TriangleAlert,
  Search,
  Send,
  ShieldCheck,
  FileSpreadsheet,
  X,
  Menu,
  ArrowRight,
  Layers3,
  Inbox,
  Plus,
  LockKeyhole,
} from "lucide-react";
import {
  current,
  shift,
  states,
  type Student,
  type Workspace,
  type Preview,
  type Detail,
} from "../lib/types";
const nav = [
  ["Overview", LayoutDashboard],
  ["Weekly roster", UsersRound],
  ["Draft review", MessageSquareText],
  ["Mentor tasks", ClipboardCheck],
  ["Dispatch", Send],
  ["History", History],
  ["Imports", FileSpreadsheet],
  ["Settings", Settings2],
  ["Contacts", ContactRound],
  ["Pipeline", Columns3],
  ["Agenda", CalendarClock],
  ["WhatsApp simulator", MessagesSquare],
  ["Integrations", Plug],
  ["Inbox & insights", Inbox],
] as const;
const colors = ["#7961ea", "#19b49a", "#f5ae42", "#f06b80", "#8996ab"];
const short = (w: string) =>
  new Date(w).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
const range = (w: string) =>
  short(w) + " – " + short(shift(w, 6)) + ", " + shift(w, 6).slice(0, 4);
const time = (t: string | number) =>
  new Date(typeof t === "number" ? t * 1000 : t).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const initials = (s: string) =>
  s
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join("")
    .toUpperCase();
const needs = (s: Student) =>
  !!(s.task || s.state === "Stalled" || s.state === "Needs review" || !s.step);
function Avatar({ s }: { s: Student }) {
  return (
    <span className={"avatar av" + ((s.id - 1) % 5)}>
      {initials(s.name || s.sid)}
    </span>
  );
}
function Badge({ text }: { text: string }) {
  return (
    <span
      className={
        "badge b" + states.indexOf(text) + " " + text.replaceAll(" ", "-")
      }
    >
      <i />
      {text.replaceAll("_", " ")}
    </span>
  );
}
function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="empty">
      <Inbox />
      {children}
    </div>
  );
}
async function request(url: string, body?: FormData) {
  const res = await fetch("/api/workspace" + url, {
    method: body ? "POST" : "GET",
    headers: { "x-electronicbit": "workspace" },
    body,
    cache: "no-store",
  });
  if (res.status === 401) window.dispatchEvent(new Event("eb-logout"));
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
export default function Page() {
  const [week, W] = useState(""),
    [data, D] = useState<Workspace>(),
    [tab, T] = useState(0),
    [chatId, selectChat] = useState(""),
    [menu, M] = useState(false),
    [picker, P] = useState(false);
  const [modal, O] = useState(""),
    [notice, N] = useState(""),
    [busy, B] = useState(false),
    [query, Q] = useState(""),
    [role, R] = useState(""),
    [status, S] = useState(""),
    [review, V] = useState(""),
    [selected, C] = useState<string[]>([]);
  const [active, I] = useState(0),
    [detail, H] = useState<Detail>(),
    [text, E] = useState(""),
    [value, F] = useState(""),
    [consent, K] = useState("unknown");
  const [file, L] = useState<File>(),
    [plan, J] = useState<Preview[]>([]),
    [digest, G] = useState("");
  const who = "Ayush Malpani";
  function chat(sid: string, w?: string | null) {
    go(11);
    selectChat(sid);
    if (w && w !== week) change(w);
  }
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function toast(msg: string) {
    N(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => N(""), 4500);
  }
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [drawer, setDrawer] = useState<Contact | null | "new" | "find">(null);
  const [compact, collapse] = useState(false);
  const dueCount = contacts.filter((r) => r.due && r.due <= istToday()).length;
  useEffect(() => {
    if (!data) return;
    let live = true;
    request("?contacts=1")
      .then((list) => {
        if (live) setContacts(list);
      })
      .catch((e) => toast(e.message));
    return () => {
      live = false;
    };
  }, [data]);
  async function saveContact(action: string, input: ContactUpdate) {
    if (busy) return false;
    B(true);
    try {
      const form = new FormData();
      Object.entries({
        week,
        who,
        action,
        value: JSON.stringify(input),
      }).forEach(([k, v]) => form.set(k, v));
      const result = await request("", form);
      const next: Workspace = await request("?week=" + week);
      D(next);
      toast(result.message);
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    } finally {
      B(false);
    }
  }
  async function showWeekly(r: Contact) {
    if (!r.week) return;
    try {
      const snapshot: Workspace = await request("?week=" + r.week);
      const record = snapshot.students.find((x) => x.id === r.snapshot);
      if (!record) throw Error("Weekly record no longer available.");
      setDrawer(null);
      go(1);
      change(r.week);
      D(snapshot);
      openStudent(record);
    } catch (e) {
      toast((e as Error).message);
    }
  }
  function go(i: number) {
    T(i);
    setDrawer(null);
    const locationUrl = new URL(location.href);
    locationUrl.searchParams.set("view", String(i));
    window.history.replaceState(null, "", locationUrl);
    M(false);
    P(false);
    O("");
    Q("");
    R("");
    S("");
    V("");
    C([]);
    window.scrollTo(0, 0);
  }
  function change(w: string) {
    if (!w || new Date(w).getUTCDay() !== 1) {
      toast("Choose a Monday");
      return;
    }
    W(w);
    P(false);
    O("");
    C([]);
    Q("");
    S("");
    R("");
    V("");
    window.history.replaceState(
      null,
      "",
      "/?week=" +
        w +
        "&view=" +
        (new URLSearchParams(location.search).get("view") || "0"),
    );
  }
  useEffect(() => {
    const w = new URLSearchParams(location.search).get("week") || current();
    W(new Date(w).getUTCDay() === 1 ? w : current());
    const view = Number(new URLSearchParams(location.search).get("view"));
    if (Number.isInteger(view) && nav[view]) T(view);

    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector("[role=dialog]")) setDrawer("find");
      }
      if (e.key === "Escape") setDrawer(null);
      if (e.key === "Escape" && !document.querySelector(".dialog progress")) {
        O("");
        M(false);
        P(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (!week) return;
    let live = true;
    request("?week=" + week)
      .then((x) => {
        if (live) D(x);
      })
      .catch((e) => toast(e.message));
    return () => {
      live = false;
    };
  }, [week]);
  const rows = data?.week === week ? data.students : [],
    s = rows.find((x) => x.id === active);
  const filtered = rows.filter(
    (r) =>
      (!role || role === r.role) &&
      (!review || review === r.review) &&
      (!status || status === r.state) &&
      [r.name, r.sid, r.role, r.stage]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const tasks = rows.filter(needs),
    open = tasks.filter((r) => !r.resolved),
    ready = rows.filter((r) => !r.exclude.length),
    approved = rows.filter((r) => r.review === "approved").length;
  const sent = rows.filter((r) => r.delivery === "simulated").length;
  const counts = states.map((k) => rows.filter((r) => r.state === k).length);
  const done = rows.reduce((a, r) => a + (r.done?.length || 0), 0),
    pending = rows.reduce((a, r) => a + (r.pending?.length || 0), 0);
  const grouped = rows.length > 25;
  const groups = new Map<string, number[]>();
  if (grouped)
    for (const r of rows) {
      const key = r.role || "Unassigned";
      const totals = groups.get(key) || [0, 0];
      totals[0] += r.done?.length || 0;
      totals[1] += r.pending?.length || 0;
      groups.set(key, totals);
    }
  const bars = grouped
    ? Array.from(groups, ([label, values]) => ({
        label,
        values,
        id: label,
        open: () => {
          go(1);
          R(label === "Unassigned" ? "" : label);
        },
      }))
    : rows.map((r) => ({
        label: r.name.split(" ")[0] || r.sid,
        values: [r.done?.length || 0, r.pending?.length || 0],
        id: r.sid,
        open: () => openStudent(r),
      }));
  const max = Math.max(1, ...bars.map((b) => b.values[0] + b.values[1]));
  const scope = week + "-" + tab;
  const rosterPage = usePages(
    filtered,
    JSON.stringify([scope, query, role, status, review]),
  );
  const previewPage = usePages(plan, digest, 10);
  const dispatchPage = usePages(rows, scope, 10);
  const confirmPage = usePages(rows, scope + modal, 10);
  const attemptsPage = usePages(data?.attempts ?? [], scope, 10);
  const auditPage = usePages(data?.events ?? [], scope);
  const openPage = usePages(open, scope, 10);
  const resolvedPage = usePages(
    tasks.filter((r) => r.resolved),
    scope,
    10,
  );
  const [processed, setProcessed] = useState(0);
  const cancel = useRef(false);
  function openStudent(r: Student, section = "profile") {
    I(r.id);
    E(r.body);
    F("");
    K(r.consent);
    H(undefined);
    O(section);
  }
  useEffect(() => {
    if (!active || !modal) return;
    let live = true;
    request("?week=" + week + "&id=" + active)
      .then((d) => {
        if (live) H(d);
      })
      .catch((e) => toast(e.message));
    return () => {
      live = false;
    };
  }, [active, modal, week]);
  function upload() {
    L(undefined);
    J([]);
    G("");
    O("upload");
  }
  async function act(
    action: string,
    tokens: string[] = [],
    value = "",
    source?: File,
  ) {
    if (busy) return;
    B(true);
    try {
      const fd = new FormData();
      Object.entries({ action, week, who, value, digest }).forEach(([key, v]) =>
        fd.set(key, v),
      );
      let simulated = 0,
        processedCount = 0;
      if (action === "dispatch") {
        cancel.current = false;
        setProcessed(0);
        for (
          let offset = 0;
          offset < tokens.length && !cancel.current;
          offset += 20
        ) {
          fd.delete("token");
          const chunk = tokens.slice(offset, offset + 20);
          chunk.forEach((t) => fd.append("token", t));
          simulated += (await request("", fd)).count;
          processedCount += chunk.length;
          setProcessed(processedCount);
        }
      } else tokens.forEach((t) => fd.append("token", t));
      if (source) fd.set("file", source);
      const result =
        action === "dispatch"
          ? {
              message:
                simulated +
                " simulated · " +
                (processedCount - simulated) +
                " skipped · " +
                (tokens.length - processedCount) +
                " remaining",
            }
          : await request("", fd);
      if (result.plan) {
        J(result.plan);
        G(result.digest);
        return;
      }
      const updated: Workspace = await request("?week=" + week);
      D(updated);
      C([]);
      O("");
      toast(result.message);
      if (action === "import") go(0);
      if (action === "dispatch") go(5);
      if (action === "edit") {
        const next = updated.students.find((x) => x.id === active);
        if (next) openStudent(next, "message");
      }
    } catch (e) {
      toast((e as Error).message);
    } finally {
      B(false);
    }
  }
  const metrics = [
    {
      label: "Total students",
      n: rows.length,
      icon: UsersRound,
      sub:
        new Set(rows.map((r) => r.role).filter(Boolean)).size +
        " learning tracks",
      to: 1,
    },
    {
      label: "Modules completed",
      n: done,
      icon: BookOpen,
      sub: pending + " pending modules",
      to: 1,
    },
    {
      label: "Drafts approved",
      n: approved,
      icon: CheckCheck,
      sub: rows.length - approved + " awaiting approval",
      to: 2,
    },
    {
      label: "Mentor follow-ups",
      n: open.length,
      icon: Clock3,
      sub: tasks.length - open.length + " resolved this week",
      to: 3,
    },
  ];
  const toggle = (t: string) =>
    C(
      selected.includes(t) ? selected.filter((k) => k !== t) : [...selected, t],
    );
  const visible = rosterPage.items.map((r) => r.token);
  const allSelected =
    !!visible.length && visible.every((k) => selected.includes(k));
  const table = (
    <section className="card table">
      <div className="line tools">
        <h2>
          {tab === 2 ? "Message queue" : "Student progress"}{" "}
          <small>{filtered.length}</small>
        </h2>
        <label className="search">
          <Search />
          <input
            placeholder="Search students"
            value={query}
            onChange={(e) => {
              Q(e.target.value);
              C([]);
            }}
          />
        </label>
        {[
          [
            role,
            R,
            "All tracks",
            [...new Set(rows.map((r) => r.role).filter(Boolean))],
          ],
          [status, S, "All statuses", states],
          [review, V, "All reviews", ["pending", "approved", "rejected"]],
        ].map(([v, set, title, opts]: any) => (
          <select
            aria-label={title}
            key={title}
            value={v}
            onChange={(e) => {
              set(e.target.value);
              C([]);
            }}
          >
            <option value="">{title}</option>
            {opts.map((x: string) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        ))}
      </div>
      {selected.length > 0 && (
        <div className="line selection">
          {selected.length} selected
          {selected.length < filtered.length && (
            <button onClick={() => C(filtered.map((r) => r.token))}>
              Select all {filtered.length} matches
            </button>
          )}
          <button
            className="primary"
            disabled={busy}
            onClick={() => act("approve", selected)}
          >
            Approve selected
          </button>
          <button onClick={() => C([])}>Clear</button>
        </div>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>
                <input
                  aria-label="Select visible"
                  type="checkbox"
                  checked={allSelected}
                  onChange={() =>
                    C(
                      allSelected
                        ? selected.filter((t) => !visible.includes(t))
                        : [...new Set([...selected, ...visible])],
                    )
                  }
                />
              </th>
              <th>Student</th>
              <th>{tab === 2 ? "Message preview" : "Learning track"}</th>
              <th>Progress</th>
              <th>{tab === 2 ? "Version" : "Modules"}</th>
              <th>Review</th>
              <th>Delivery</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rosterPage.items.map((r) => (
              <tr
                key={r.id}
                onClick={() =>
                  openStudent(r, tab === 2 ? "message" : "profile")
                }
              >
                <td onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={"Select " + r.sid}
                    checked={selected.includes(r.token)}
                    onChange={() => toggle(r.token)}
                  />
                </td>
                <td>
                  <button className="person">
                    <Avatar s={r} />
                    <span>
                      {r.name || "Unnamed"}
                      <small>
                        {r.sid}{" "}
                        {r.contactHold && (
                          <TriangleAlert aria-label="Contact issue" />
                        )}
                      </small>
                    </span>
                  </button>
                </td>
                <td className="clip">{tab === 2 ? r.body : r.role || "—"}</td>
                <td>
                  <Badge text={r.state} />
                </td>
                <td>
                  {tab === 2 ? (
                    "v" + r.rev
                  ) : (
                    <span className="module">
                      <Check />
                      {r.done?.length ?? "—"} <Clock3 />
                      {r.pending?.length ?? "—"}
                    </span>
                  )}
                </td>
                <td>
                  <Badge text={r.review} />
                </td>
                <td>
                  <span className="delivery">
                    {r.delivery === "simulated" ? <CheckCheck /> : <Clock3 />}
                    {r.delivery}
                  </span>
                </td>
                <td>
                  <ChevronRight />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rosterPage.controls}
      {!filtered.length && <Empty>No matching students</Empty>}
    </section>
  );
  return (
    <div className={"shell " + (compact ? "compact" : "")}>
      {drawer === "find" ? (
        <QuickFind
          rows={contacts}
          open={setDrawer}
          close={() => setDrawer(null)}
        />
      ) : (
        drawer && (
          <ContactDrawer
            key={drawer === "new" ? "new" : drawer.sid}
            create={drawer === "new"}
            contact={drawer === "new" ? null : drawer}
            save={saveContact}
            request={request}
            weekly={showWeekly}
            simulate={(r) => chat(r.sid, r.week)}
            owners={[
              ...new Set([
                who,
                ...contacts.map((r) => r.mentor).filter(Boolean),
              ]),
            ]}
            close={() => setDrawer(null)}
            busy={busy}
          />
        )
      )}
      {menu && <div className="veil" onClick={() => M(false)} />}
      <aside className={menu ? "shown" : ""}>
        <div className="brand">
          <span>
            <CircuitBoard />
          </span>
          <strong>ElectronicBit</strong>
        </div>
        {[0, 8, 9, 10, 1, 3, 11, 13, 2, 4, 5, 6, 12, 7].map((i) => {
          const [title, Icon] = nav[i];
          const section = (
            {
              0: "Workspace",
              1: "Weekly progress",
              11: "Messaging",
              5: "Administration",
            } as Record<number, string>
          )[i];
          return (
            <div key={i}>
              {section && <small>{section}</small>}
              <button
                title={title}
                aria-label={title}
                aria-current={tab === i ? "page" : undefined}
                className={tab === i ? "active" : ""}
                onClick={() => go(i)}
              >
                <Icon />
                <span>{title}</span>
                {i === 3 && !!open.length && <b>{open.length}</b>}
                {i === 2 && rows.length > approved && (
                  <b>{rows.length - approved}</b>
                )}
                {i === 10 && !!dueCount && <b>{dueCount}</b>}
              </button>
            </div>
          );
        })}
        <div className="bottom">
          <div className="safe">
            <ShieldCheck />
            Local simulator
            <p>
              Practice and bulk dispatch stay local. External sends require
              separate confirmation.
            </p>
          </div>
          <button className="account" onClick={() => go(7)}>
            <span className="avatar">{initials(who)}</span>
            <span>
              {who}
              <small>Founder</small>
            </span>
            <Settings2 />
          </button>
        </div>
      </aside>
      <main>
        <header>
          <button className="mobile" onClick={() => M(true)}>
            <Menu />
          </button>
          <button
            className="collapse"
            aria-label="Toggle sidebar"
            onClick={() => collapse(!compact)}
          >
            <PanelLeft />
          </button>
          <div className="crumb">
            Workspace <ChevronRight /> <strong>{nav[tab][0]}</strong>
          </div>
          <button
            className="find"
            onClick={() => setDrawer("find")}
            aria-label="Search all contacts"
          >
            <Search />
            <span>Search contacts</span>
            <kbd>⌘ K</kbd>
          </button>
          <button
            className="bell"
            aria-label="Due follow-ups"
            onClick={() => go(10)}
          >
            <Bell />
            {dueCount > 0 && <i />}
          </button>
          <span className="sim">
            <FlaskConical />{" "}
            {tab === 13 ? "INBOX" : tab === 12 ? "CONNECTIONS" : "SIMULATION"}
          </span>
          <button
            className="bell"
            title="Sign out"
            aria-label="Sign out"
            onClick={() =>
              signOut().catch(() => toast("Unable to sign out. Retry."))
            }
          >
            <LogOut />
          </button>
          {tab >= 8 && tab <= 10 ? (
            <strong className="globalScope">All weeks</strong>
          ) : (
            <div className="dates">
              <button
                aria-label="Previous week"
                onClick={() => change(shift(week, -7))}
              >
                <ChevronLeft />
              </button>
              <button onClick={() => P(!picker)}>
                <CalendarDays />
                {week && range(week)}
                <ChevronDown />
              </button>
              <button
                aria-label="Next week"
                onClick={() => change(shift(week, 7))}
              >
                <ChevronRight />
              </button>
              {picker && (
                <div className="picker card">
                  <h3>Week starting Monday</h3>
                  <input
                    type="date"
                    min="1970-01-05"
                    step="7"
                    value={week}
                    onChange={(e) => change(e.target.value)}
                  />
                  <button onClick={() => change(current())}>This week</button>
                  <small>Imported weeks · IST</small>
                  {data?.weeks.map((w) => (
                    <button key={w} onClick={() => change(w)}>
                      {range(w)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </header>
        <div className="content">
          {data?.synthetic && (
            <div className="warning" style={{ marginBottom: 16 }}>
              Synthetic demo · Separate database · Phone numbers intentionally
              blank
            </div>
          )}
          <div className="title line">
            <div>
              <h1>{tab === 0 ? "Weekly overview" : nav[tab][0]}</h1>
              <p>
                {
                  [
                    "Track student progress and manage weekly WhatsApp updates.",
                    "Open a student to explore their roadmap, contact and weekly history.",
                    "Review personalized messages and approve the current revisions.",
                    "Keep a record of mentor support and outstanding questions.",
                    "Review the simulated recipients and real delivery holds.",
                    "Explore receipts and activity for the selected week.",
                    "Check workbook versions and run a weekly import.",
                    "Review founder permissions and delivery safeguards.",
                    "Manage student relationships across every reporting week.",
                    "Move students between stages and assign the next action.",
                    "Plan mentor outreach and track due dates in India Standard Time.",
                    "Rehearse the weekly message and explore possible responses. This does not dispatch or approve drafts.",
                    "Connect an approved data source, check AI availability and manage provider delivery.",
                    "Review incoming messages, response patterns and mentor follow-ups.",
                  ][tab]
                }
              </p>
            </div>
            {(tab === 0 || (tab >= 8 && tab <= 10)) && (
              <button
                className={tab === 0 ? "secondary add" : "primary"}
                onClick={() => setDrawer("new")}
              >
                <Plus />
                Add contact
              </button>
            )}
            {[0, 1, 6].includes(tab) && (
              <button className="primary" onClick={upload}>
                <UploadCloud />
                Import workbook
              </button>
            )}
            {tab === 2 && (
              <button className="primary" onClick={() => go(4)}>
                Review dispatch <ArrowRight />
              </button>
            )}
            {tab === 3 && (
              <button
                className="primary"
                onClick={() => {
                  F("");
                  I(rows[0]?.id);
                  O("task");
                }}
                disabled={!rows.length}
              >
                <Plus />
                New follow-up
              </button>
            )}
          </div>
          {!data || data.week !== week ? (
            <Empty>Loading workspace…</Empty>
          ) : !rows.length && tab < 5 ? (
            <section className="card blank">
              <FileSpreadsheet />
              <h2>Start a new reporting week</h2>
              <p>
                Choose an XLSX file to preview student progress for{" "}
                {range(week)}.
              </p>
              <button className="primary" onClick={upload}>
                Preview workbook
              </button>
              {data.weeks[0] && (
                <button onClick={() => change(data.weeks[0])}>
                  Open latest import
                </button>
              )}
            </section>
          ) : (
            <>
              {tab === 13 && (
                <InboxView key={week} week={week} practice={chat} />
              )}
              {tab === 12 && (
                <Integrations
                  key={week}
                  week={week}
                  students={rows}
                  refresh={async () => D(await request("?week=" + week))}
                />
              )}
              {tab === 11 && (
                <Chat
                  key={week}
                  week={week}
                  contacts={contacts}
                  selected={chatId}
                  choose={selectChat}
                  request={request}
                  profile={setDrawer}
                />
              )}
              {tab >= 8 && tab <= 10 && (
                <CRM
                  key={tab}
                  tab={tab}
                  rows={contacts}
                  open={setDrawer}
                  save={saveContact}
                  busy={busy}
                  who={who}
                />
              )}
              {tab === 0 && (
                <>
                  <div className="metrics">
                    {metrics.map(({ label, n, icon: Icon, sub, to }, i) => (
                      <button
                        key={label}
                        className={"card metric m" + i}
                        onClick={() => go(to)}
                      >
                        <span>
                          <Icon />
                        </span>
                        <div>
                          {label}
                          <b>{n}</b>
                          <small>{sub}</small>
                        </div>
                        <ArrowUpRight />
                      </button>
                    ))}
                  </div>
                  <div className="charts">
                    <section className="card">
                      <h2>Progress breakdown</h2>
                      <div className="chart">
                        <div
                          className="ring"
                          style={{
                            background:
                              "conic-gradient(" +
                              states
                                .map(
                                  (k, i) =>
                                    colors[i] +
                                    " " +
                                    (counts
                                      .slice(0, i)
                                      .reduce((a, b) => a + b, 0) *
                                      100) /
                                      rows.length +
                                    "% " +
                                    (counts
                                      .slice(0, i + 1)
                                      .reduce((a, b) => a + b, 0) *
                                      100) /
                                      rows.length +
                                    "%",
                                )
                                .join(",") +
                              ")",
                          }}
                        >
                          <div>
                            {rows.length}
                            <small>Students</small>
                          </div>
                        </div>
                        <div className="legend">
                          {states.map(
                            (k, i) =>
                              (i !== 4 || !!counts[i]) && (
                                <button
                                  key={k}
                                  onClick={() => {
                                    go(1);
                                    S(k);
                                  }}
                                >
                                  <i style={{ background: colors[i] }} />
                                  {k}
                                  <b>{counts[i]}</b>
                                  <small>
                                    {Math.round(
                                      (counts[i] * 100) / rows.length,
                                    )}
                                    %
                                  </small>
                                </button>
                              ),
                          )}
                        </div>
                      </div>
                    </section>
                    <section className="card">
                      <div className="line">
                        <h2>
                          {grouped ? "Modules by track" : "Module activity"}
                        </h2>
                        <span className="keys">
                          <i />
                          Completed
                          <i />
                          Pending
                        </span>
                      </div>
                      <div className={grouped ? "bars grouped" : "bars"}>
                        {bars.map(({ label, values, id, open }) => (
                          <button
                            key={id}
                            onClick={open}
                            title={
                              label +
                              " · " +
                              values[0] +
                              " completed · " +
                              values[1] +
                              " pending"
                            }
                          >
                            <span>{label}</span>
                            <div>
                              {values.map((v, i) => (
                                <b
                                  key={i}
                                  style={{ width: (v / max) * 100 + "%" }}
                                >
                                  {v || ""}
                                </b>
                              ))}
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  </div>
                  <div className="line alerts">
                    <span>
                      <TriangleAlert />
                      {rows.filter((r) => r.contactHold).length} flagged contact
                      {rows.filter((r) => r.contactHold).length === 1
                        ? ""
                        : "s"}
                    </span>
                    <span>
                      <LockKeyhole />
                      {rows.filter((r) => r.consent !== "opted_in").length}{" "}
                      consent holds
                    </span>
                    <span>
                      <CheckCheck />
                      {sent} simulated
                    </span>
                    <button onClick={() => go(4)}>
                      View dispatch <ArrowRight />
                    </button>
                  </div>
                </>
              )}
              {tab <= 2 && table}
              {tab === 3 && (
                <div className="two">
                  {[false, true].map((done) => (
                    <section key={String(done)} className="card">
                      <h2>
                        {done ? "Resolved" : "Open"}{" "}
                        <small>
                          {tasks.filter((r) => !!r.resolved === done).length}
                        </small>
                      </h2>
                      {(done ? resolvedPage : openPage).controls}
                      {(done ? resolvedPage : openPage).items.map((r) => (
                        <article key={r.id}>
                          <div className="line">
                            <button
                              className="person"
                              onClick={() => openStudent(r)}
                            >
                              <Avatar s={r} />
                              {r.name || r.sid}
                            </button>
                            <Badge text={r.state} />
                          </div>
                          <p>{r.task || r.issues.join(" · ")}</p>
                          <small>{r.owner || "Unassigned"}</small>
                          <div className="line">
                            <button
                              onClick={() => {
                                I(r.id);
                                F(r.task || "");
                                O("task");
                              }}
                            >
                              Edit task
                            </button>
                            <button
                              disabled={busy}
                              onClick={() =>
                                act(done ? "reopen" : "resolve", [r.token])
                              }
                            >
                              {done ? "Reopen" : "Mark resolved"}
                            </button>
                          </div>
                        </article>
                      ))}
                      {!tasks.some((r) => !!r.resolved === done) && (
                        <Empty>No tasks</Empty>
                      )}
                    </section>
                  ))}
                </div>
              )}
              {tab === 4 && (
                <section className="card">
                  <div className="line">
                    <h2>
                      {ready.length} ready · {rows.length - ready.length}{" "}
                      excluded
                    </h2>
                    <button
                      className="primary"
                      disabled={!ready.length || busy}
                      onClick={() => O("confirm")}
                    >
                      <Send />
                      Simulate dispatch
                    </button>
                  </div>
                  <p>
                    Bulk dispatch is simulated. Use Integrations for individual
                    provider submissions.
                  </p>
                  {dispatchPage.controls}
                  {dispatchPage.items.map((r) => (
                    <article key={r.id}>
                      <div className="line">
                        <button
                          className="person"
                          onClick={() => openStudent(r, "message")}
                        >
                          <Avatar s={r} />
                          {r.name || r.sid}
                        </button>
                        <strong>
                          {r.target} · v{r.rev}
                        </strong>
                        <Badge text={r.exclude.join(", ") || "Ready"} />
                      </div>
                      <p>
                        Real holds ·{" "}
                        {[
                          "Simulation only",
                          r.consent !== "opted_in" && "Consent " + r.consent,
                          r.review !== "approved" && "Approval required",
                          ...r.issues,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </article>
                  ))}
                </section>
              )}
              {tab === 5 && (
                <div className="two">
                  <section className="card">
                    <h2>
                      Simulation attempts <small>{data.attempts.length}</small>
                    </h2>
                    {attemptsPage.controls}
                    {attemptsPage.items.map((a, i) => (
                      <details key={a.sid + "-" + a.at}>
                        <summary>
                          {a.sid} · v{a.rev} · {a.state}
                          <small>
                            {a.receipt} · {time(a.at)}
                          </small>
                        </summary>
                        <p>{a.body}</p>
                      </details>
                    ))}
                    {!data.attempts.length && <Empty>No attempts</Empty>}
                  </section>
                  <section className="card">
                    <h2>Audit trail</h2>
                    {auditPage.controls}
                    {auditPage.items.map((e, i) => (
                      <article key={i}>
                        {e.action}
                        <small>
                          {e.actor} · {time(e.at)}
                        </small>
                      </article>
                    ))}
                    {!data.events.length && <Empty>No activity</Empty>}
                  </section>
                </div>
              )}
              {tab === 6 && (
                <section className="card">
                  <h2>Workbook imports</h2>
                  {data.imports.map((i) => (
                    <article key={i.id}>
                      Import #{i.id} · {time(i.at)} IST
                      <small>SHA-256 · {i.digest}</small>
                    </article>
                  ))}
                  {!data.imports.length && (
                    <Empty>No imports for this week</Empty>
                  )}
                </section>
              )}
              {tab === 7 && (
                <div className="two">
                  <section className="card stack">
                    <h2>Founder access</h2>
                    <div className="identity">
                      <span className="avatar av1">AM</span>
                      <div>
                        <b>Ayush Malpani</b>
                        <small>Founder · Full CRM permissions</small>
                      </div>
                      <ShieldCheck />
                    </div>
                    <p>
                      Only the founder can sign in. Assigned mentors are labels
                      and have no access.
                    </p>
                    <button
                      onClick={() =>
                        signOut().catch(() =>
                          toast("Unable to sign out. Retry."),
                        )
                      }
                    >
                      <LogOut />
                      Sign out of this session
                    </button>
                  </section>
                  <section className="card">
                    <h2>Workspace controls</h2>
                    <article>Asia/Kolkata · Monday to Sunday</article>
                    <article>
                      Storage and provider settings are in Integrations.
                    </article>
                    <article>
                      Practice and bulk dispatch use synthetic recipients. Check
                      Integrations for external delivery.
                    </article>
                    <article>Scheduled imports create drafts only</article>
                  </section>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) O("");
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            className={"dialog card " + modal}
          >
            <div className="line">
              <span className="sim">
                <FlaskConical /> SIMULATION
              </span>
              <small>{range(week)}</small>
              <button aria-label="Close" disabled={busy} onClick={() => O("")}>
                <X />
              </button>
            </div>
            {modal === "upload" ? (
              <>
                <h2>Import weekly progress</h2>
                <p>
                  Select a workbook for the week above. Changes reset approval.
                  Omitted students stay in this week.
                </p>
                <label className="drop">
                  <FileSpreadsheet />
                  {file?.name || "Choose an Excel workbook"}
                  <small>XLSX · up to 5 MB</small>
                  <input
                    type="file"
                    disabled={busy}
                    accept=".xlsx"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      L(file);
                      J([]);
                      if (file) act("preview", [], "", file);
                    }}
                  />
                </label>
                {busy && <p>Reading workbook…</p>}
                {plan.length > 0 && (
                  <>
                    <h3>
                      {plan.length} students ·{" "}
                      {plan.filter((r) => r.change !== "Unchanged").length}{" "}
                      changes
                    </h3>
                    {previewPage.controls}
                    <div className="scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Row</th>
                            <th>Student</th>
                            <th>Progress</th>
                            <th>Done / pending</th>
                            <th>Contact & issues</th>
                            <th>Result</th>
                          </tr>
                        </thead>
                        <tbody>
                          {previewPage.items.map((r) => (
                            <tr key={r.sid}>
                              <td>{r.row}</td>
                              <td>
                                {r.name}
                                <small>{r.sid}</small>
                              </td>
                              <td>{r.state}</td>
                              <td>
                                {r.done ?? "?"} / {r.pending ?? "?"}
                              </td>
                              <td>
                                {r.mask}
                                <small>{r.issues.join(" · ")}</small>
                              </td>
                              <td>{r.change}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => act("import", [], "", file)}
                    >
                      Run week & create drafts
                    </button>
                  </>
                )}
              </>
            ) : modal === "confirm" ? (
              <>
                <h2>Confirm simulation</h2>
                <p>
                  {ready.length} synthetic recipients ·{" "}
                  {rows.length - ready.length} excluded · 0 real sends
                </p>
                {confirmPage.controls}
                <div className="batch">
                  {confirmPage.items.map((r) => (
                    <article key={r.id}>
                      {r.sid} · {r.target} ·{" "}
                      {r.exclude.join(", ") || "Included"}
                    </article>
                  ))}
                </div>
                {busy && (
                  <>
                    <progress max={ready.length} value={processed} />
                    <span role="status">
                      {processed} of {ready.length} processed · keep this tab
                      open
                    </span>
                    <button
                      onClick={() => {
                        cancel.current = true;
                      }}
                    >
                      Stop after current batch
                    </button>
                  </>
                )}
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    act(
                      "dispatch",
                      ready.map((r) => r.token),
                    )
                  }
                >
                  Confirm simulation
                </button>
              </>
            ) : (
              s && (
                <>
                  {modal === "task" ? (
                    <>
                      <h2>Mentor follow-up</h2>
                      <select
                        value={active}
                        onChange={(e) => {
                          I(+e.target.value);
                          F("");
                        }}
                      >
                        {rows.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} · {r.sid}
                          </option>
                        ))}
                      </select>
                      <textarea
                        placeholder="What support does the student need?"
                        value={value}
                        onChange={(e) => F(e.target.value)}
                      />
                      <button
                        disabled={busy || !value.trim()}
                        className="primary"
                        onClick={() => act("task", [s.token], value)}
                      >
                        Assign to {who}
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="person heading">
                        <Avatar s={s} />
                        <div>
                          <h2>{s.name || s.sid}</h2>
                          <small>
                            {s.sid} · {s.role} · Row {s.row}
                          </small>
                        </div>
                      </div>
                      <div className="tabs">
                        {["profile", "message", "contact"].map((k, i) => (
                          <button
                            key={k}
                            className={modal === k ? "chosen" : ""}
                            onClick={() => {
                              O(k);
                              F("");
                            }}
                          >
                            {["Progress", "Draft review", "Consent"][i]}
                          </button>
                        ))}
                      </div>
                      {modal === "profile" ? (
                        <>
                          <div className="line">
                            <Badge text={s.state} />
                            <span>{s.stage}</span>
                          </div>
                          {s.issues.length > 0 && (
                            <div className="warning">
                              {s.issues.join(" · ")} · Reported status{" "}
                              {s.status || "missing"}
                            </div>
                          )}
                          {[s.done, s.pending].map((items, i) => (
                            <div key={i}>
                              <h3>{i ? "Pending" : "Completed"}</h3>
                              {items?.length
                                ? items.map((m, j) => (
                                    <p key={j}>
                                      {i ? "○" : "✓"} {m}
                                    </p>
                                  ))
                                : items
                                  ? "None"
                                  : "Unknown"}
                            </div>
                          ))}
                          <h3>Next roadmap step</h3>
                          <p>{s.step || "Mentor decision required"}</p>
                          <div className="note">
                            <b>Private mentor notes</b>
                            <p>{detail?.notes || "—"}</p>
                          </div>
                          <button
                            onClick={() => {
                              const contact = contacts.find(
                                (r) => r.sid === s.sid,
                              );
                              if (contact) {
                                O("");
                                setDrawer(contact);
                              }
                            }}
                          >
                            <ContactRound />
                            Open CRM profile
                          </button>
                          <button onClick={() => chat(s.sid)}>
                            <MessagesSquare />
                            Open WhatsApp simulator
                          </button>
                          <h3>Weekly history</h3>
                          {detail?.history.map((h) => (
                            <p key={h.week}>
                              {range(h.week)} · {h.state} · {h.done ?? "?"}{" "}
                              completed · {h.delivery}
                            </p>
                          ))}
                          <div className="line">
                            <button
                              onClick={() => {
                                F(s.task || "");
                                O("task");
                              }}
                            >
                              Follow up
                            </button>
                            <button
                              className="primary"
                              onClick={() => O("message")}
                            >
                              Review draft <ArrowRight />
                            </button>
                          </div>
                        </>
                      ) : modal === "message" ? (
                        <>
                          <div className="line">
                            <Badge text={s.review} />
                            <span>
                              Revision {s.rev} · {s.delivery}
                            </span>
                          </div>
                          {s.at && (
                            <small>
                              {s.reviewer} · {time(s.at)} {s.reason}
                            </small>
                          )}
                          <button
                            disabled={text !== s.body}
                            onClick={() => chat(s.sid)}
                          >
                            <MessagesSquare />
                            Practice saved draft in WhatsApp simulator
                          </button>
                          {!data?.synthetic && (
                            <>
                              <button
                                disabled={busy || text !== s.body}
                                onClick={async () => {
                                  B(true);
                                  const target = s.id;
                                  try {
                                    const result = await integration(
                                      week,
                                      "draft",
                                      { token: s.token },
                                    );
                                    if (
                                      document.querySelector(
                                        '[data-draft-id="' + target + '"]',
                                      ) &&
                                      result.ai
                                    )
                                      E(result.body);
                                    toast(
                                      result.ai
                                        ? "Nemotron alternative · review and save to reset approval"
                                        : "Offline fallback · existing draft preserved",
                                    );
                                  } catch (e) {
                                    toast((e as Error).message);
                                  } finally {
                                    B(false);
                                  }
                                }}
                              >
                                <BrainCircuit />
                                Suggest tone with Nemotron
                              </button>
                              <small>
                                Uses weekly status, module counts and progress
                                flags. Generates a new template version. Save to
                                replace the current text.
                              </small>
                            </>
                          )}
                          <textarea
                            disabled={busy}
                            data-draft-id={s.id}
                            className="bubble"
                            value={text}
                            onChange={(e) => E(e.target.value)}
                          />
                          <small>
                            {text.length} characters ·{" "}
                            {s.delivery === "simulated"
                              ? "Already simulated. Editing will not unlock repeat dispatch."
                              : "Saving a change resets approval."}
                          </small>
                          <div className="line">
                            <button
                              disabled={busy || text === s.body || !text.trim()}
                              onClick={() => act("edit", [s.token], text)}
                            >
                              Save edit
                            </button>
                            <button
                              className="primary"
                              disabled={
                                busy ||
                                text !== s.body ||
                                s.review === "approved"
                              }
                              onClick={() => act("approve", [s.token])}
                            >
                              <Check />
                              Approve draft
                            </button>
                          </div>
                          <div className="line">
                            <input
                              placeholder="Rejection reason"
                              value={value}
                              onChange={(e) => F(e.target.value)}
                            />
                            <button
                              disabled={!value.trim() || busy}
                              onClick={() => act("reject", [s.token], value)}
                            >
                              Reject
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <h3>WhatsApp · {s.mask}</h3>
                          <p>
                            {s.contactHold
                              ? s.error || "Shared number"
                              : "Format valid. Ownership is unverified."}
                          </p>
                          <p>
                            Consent · {s.consent} · {s.consentSource}
                          </p>
                          <select
                            value={consent}
                            onChange={(e) => K(e.target.value)}
                          >
                            {["unknown", "opted_in", "opted_out"].map((k) => (
                              <option key={k}>{k}</option>
                            ))}
                          </select>
                          <input
                            placeholder="Source or evidence reference"
                            value={value}
                            onChange={(e) => F(e.target.value)}
                          />
                          <button
                            className="primary"
                            disabled={busy || !value.trim()}
                            onClick={() => act(consent, [s.token], value)}
                          >
                            Record consent
                          </button>
                        </>
                      )}
                    </>
                  )}
                </>
              )
            )}
          </section>
        </div>
      )}
      {notice && (
        <button className="toast" role="status" onClick={() => N("")}>
          {notice}
          <X />
        </button>
      )}
    </div>
  );
}
