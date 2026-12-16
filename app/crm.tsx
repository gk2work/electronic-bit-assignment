"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarClock,
  Check,
  ChevronRight,
  GripVertical,
  MessageSquarePlus,
  UserRound,
  Search,
  X,
} from "lucide-react";
import {
  type Contact,
  type ContactUpdate,
  type Interaction,
  stages,
  priorities,
  istToday,
} from "../lib/types";
import { usePages } from "./use-pages";

const blank: Contact = {
  sid: "",
  name: "",
  role: "",
  phase: "New",
  mentor: "",
  tag: "",
  priority: "Normal",
  due: "",
  nextAction: "",
  version: 0,
  week: null,
  snapshot: null,
  mask: "No contact",
  progress: "",
  consent: "unknown",
};
const matches = (r: Contact, q: string) =>
  [r.name, r.role, r.sid, r.tag, r.mentor, r.nextAction, r.email]
    .join(" ")
    .toLowerCase()
    .includes(q.trim().toLowerCase());
const day = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
function Face({ r }: { r: Contact }) {
  return (
    <span
      className={"avatar av" + ((r.sid.charCodeAt(r.sid.length - 1) || 0) % 5)}
    >
      {(r.name || r.sid)
        .split(/\s+/)
        .map((s) => s[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()}
    </span>
  );
}
function Due({ r }: { r: Contact }) {
  return r.due ? (
    <span className={"deadline " + (r.due < istToday() ? "late" : "")}>
      <CalendarClock />
      {r.due === istToday() ? "Today" : day(r.due)}
    </span>
  ) : (
    <small>Unscheduled</small>
  );
}
function ContactName({ r }: { r: Contact }) {
  return (
    <span className="person">
      <Face r={r} />
      <span>
        {r.name || r.sid}
        <small>
          {r.sid}
          {r.tag ? " · " + r.tag : ""}
        </small>
      </span>
    </span>
  );
}
type Save = (action: string, input: ContactUpdate) => Promise<boolean>;
export function QuickFind({
  rows,
  open,
  close,
}: {
  rows: Contact[];
  open: (c: Contact) => void;
  close: () => void;
}) {
  const [q, set] = useState("");
  const hits = rows.filter((r) => matches(r, q)).slice(0, 8);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        className="dialog card quick"
        role="dialog"
        aria-label="Search CRM"
      >
        <label>
          <Search />
          <input
            autoFocus
            value={q}
            onChange={(e) => set(e.target.value)}
            placeholder="Search all students, tags or owners"
            onKeyDown={(e) => {
              if (e.key === "Enter" && hits[0]) open(hits[0]);
            }}
          />
          <button aria-label="Close search" onClick={close}>
            <X />
          </button>
        </label>
        <small>ALL CONTACTS · ALL WEEKS</small>
        {hits.map((r) => (
          <button key={r.sid} onClick={() => open(r)}>
            <ContactName r={r} />
            <ChevronRight />
          </button>
        ))}
        {!hits.length && <p>No matching contacts</p>}
      </section>
    </div>
  );
}
export function ContactDrawer({
  contact,
  create,
  close,
  save,
  request,
  busy,
  weekly,
  simulate,
  owners,
}: {
  contact: Contact | null;
  create: boolean;
  close: () => void;
  save: Save;
  request: (url: string) => Promise<Interaction[]>;
  busy: boolean;
  weekly: (c: Contact) => void;
  simulate: (c: Contact) => void;
  owners: string[];
}) {
  const [r, set] = useState(contact || blank);
  const [number, setNumber] = useState("");
  const [events, history] = useState<Interaction[]>([]);
  const [kind, type] = useState("Note"),
    [description, write] = useState(""),
    [error, report] = useState("");
  const [tab, view] = useState("Details");
  const load = () =>
    request("?sid=" + encodeURIComponent(r.sid))
      .then(history)
      .catch(() => report("Unable to load history."));
  useEffect(() => {
    if (!create) void load();
  }, []);
  const update =
    (field: keyof Contact) =>
    (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >,
    ) =>
      set({ ...r, [field]: e.target.value });
  return (
    <div
      className="overlay sideveil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) close();
      }}
    >
      <section
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Contact details"
      >
        <div className="line">
          <small>STUDENT CRM</small>
          <button aria-label="Close contact" onClick={close}>
            <X />
          </button>
        </div>
        {create ? (
          <h2>New contact</h2>
        ) : (
          <>
            <ContactName r={contact!} />
            <div className="tabs">
              {["Details", "Activity"].map((t) => (
                <button
                  key={t}
                  className={tab === t ? "chosen" : ""}
                  onClick={() => view(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </>
        )}
        {tab === "Details" ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await save(create ? "create" : "save", { ...r, mobile: number })
              )
                close();
            }}
          >
            {!create && (
              <div className="source">
                <span>WhatsApp · {r.mask}</span>
                <span>Consent · {r.consent.replace("_", " ")}</span>
                <button type="button" onClick={() => simulate(r)}>
                  WhatsApp simulator <ArrowRight />
                </button>
                {r.week && (
                  <button type="button" onClick={() => weekly(r)}>
                    View progress · {day(r.week)} <ArrowRight />
                  </button>
                )}
              </div>
            )}
            <h3>Student details</h3>
            <div className="fields">
              <label>
                Student ID
                <input
                  required
                  disabled={!create}
                  maxLength={60}
                  value={r.sid}
                  placeholder="EB-106"
                  onChange={update("sid")}
                />
              </label>
              <label>
                Full name
                <input
                  required
                  value={r.name}
                  maxLength={150}
                  onChange={update("name")}
                />
              </label>
              <label>
                Email address
                <input
                  type="email"
                  maxLength={200}
                  value={r.email || ""}
                  onChange={update("email")}
                />
              </label>
              <label>
                CRM mobile
                <input
                  type="tel"
                  placeholder={r.crmMask || "Optional · India"}
                  maxLength={16}
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                />
              </label>
              <label>
                Learning track
                <input
                  value={r.role}
                  maxLength={150}
                  onChange={update("role")}
                />
              </label>
              <label>
                Tag
                <input
                  value={r.tag}
                  placeholder="Cohort A"
                  maxLength={100}
                  onChange={update("tag")}
                />
              </label>
              <label>
                Mentor owner
                <input
                  list="owners"
                  value={r.mentor}
                  maxLength={100}
                  placeholder="Unassigned"
                  onChange={update("mentor")}
                />
              </label>
              <datalist id="owners">
                {owners.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </datalist>
              <label>
                Stage
                <select value={r.phase} onChange={update("phase")}>
                  {stages.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            <h3>Next follow-up</h3>
            <div className="fields">
              <label>
                Priority
                <select value={r.priority} onChange={update("priority")}>
                  {priorities.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <label>
                Due date · IST
                <input type="date" value={r.due} onChange={update("due")} />
              </label>
            </div>
            <label>
              Next action
              <textarea
                placeholder="What needs to happen next?"
                required={!!r.due}
                maxLength={350}
                value={r.nextAction}
                onChange={update("nextAction")}
              />
            </label>
            <small>
              CRM changes stay separate from progress reports and consent.
            </small>
            <div className="line">
              <button type="button" onClick={close}>
                Cancel
              </button>
              <button className="primary" disabled={busy}>
                {create ? "Create contact" : "Save changes"}
              </button>
            </div>
          </form>
        ) : (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (await save("log", { sid: r.sid, kind, description })) {
                  write("");
                  await load();
                }
              }}
            >
              <label>
                Record an activity
                <select value={kind} onChange={(e) => type(e.target.value)}>
                  {["Note", "Call", "Meeting", "Email"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <textarea
                required
                value={description}
                onChange={(e) => write(e.target.value)}
                maxLength={2000}
                placeholder="Private summary for your team"
              />
              <div className="line">
                <small>Logging never sends a message.</small>
                <button
                  disabled={busy || !description.trim()}
                  className="primary"
                >
                  <MessageSquarePlus />
                  Log activity
                </button>
              </div>
            </form>
            <h3>Activity timeline</h3>
            {error && <p>{error}</p>}
            {events.map((item, i) => (
              <div className="timeline" key={i}>
                <b>{item.kind}</b>
                <p>{item.description}</p>
                <small>
                  {item.actor} ·{" "}
                  {new Date(item.at).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}{" "}
                  IST
                </small>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
function Lane({
  stage,
  rows,
  save,
  open,
}: {
  stage: Contact["phase"];
  rows: Contact[];
  save: Save;
  open: (c: Contact) => void;
}) {
  const list = rows.filter((r) => r.phase === stage);
  const page = usePages(list, stage + list.length, 10);
  const [over, set] = useState(false);
  return (
    <div
      className={"lane phase" + stages.indexOf(stage) + (over ? " over" : "")}
      onDragOver={(e) => {
        e.preventDefault();
        set(true);
      }}
      onDragLeave={() => set(false)}
      onDrop={(e) => {
        e.preventDefault();
        set(false);
        const c = rows.find(
          (r) => r.sid === e.dataTransfer.getData("text/plain"),
        );
        if (c && c.phase !== stage) void save("save", { ...c, phase: stage });
      }}
    >
      <h3>
        <i />
        {stage}
        <small>{list.length}</small>
      </h3>
      {page.items.map((r) => (
        <div
          key={r.sid}
          draggable
          onDragStart={(e) => e.dataTransfer.setData("text/plain", r.sid)}
          className="deal"
        >
          <button onClick={() => open(r)}>
            <ContactName r={r} />
            <GripVertical />
          </button>
          <small>{r.role || "No track assigned"}</small>
          {r.nextAction && <p>{r.nextAction}</p>}
          <div className="line">
            <span className={"prio " + r.priority}>{r.priority}</span>
            <Due r={r} />
          </div>
          <div className="line">
            <small>{r.mentor || "Unassigned"}</small>
            <select
              aria-label={"Move " + r.sid}
              value={r.phase}
              onChange={(e) =>
                void save("save", {
                  ...r,
                  phase: e.target.value as Contact["phase"],
                })
              }
            >
              {stages.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
        </div>
      ))}
      {page.controls}
      {!list.length && <p>Drop a contact here</p>}
    </div>
  );
}
export function CRM({
  tab,
  rows,
  open,
  save,
  busy,
  who,
}: {
  tab: number;
  rows: Contact[];
  open: (c: Contact) => void;
  save: Save;
  busy: boolean;
  who: string;
}) {
  const [q, search] = useState(""),
    [owner, filter] = useState(""),
    [stage, phase] = useState(""),
    [mode, choose] = useState("All"),
    [sort, order] = useState(tab === 10 ? "Due date" : "Name");
  const [assign, showAssign] = useState(false),
    [mentor, setMentor] = useState("");
  const today = istToday();
  const choices = [
    "All",
    "My contacts",
    "Unassigned",
    "Overdue",
    "Due today",
    "Urgent",
  ];
  const base = rows.filter((r) => tab !== 10 || r.nextAction);
  const inMode = (r: Contact, k: string) =>
    k === "All" ||
    (k === "My contacts" && r.mentor === who) ||
    (k === "Unassigned" && !r.mentor) ||
    (k === "Overdue" && !!r.due && r.due < today) ||
    (k === "Due today" && r.due === today) ||
    (k === "Urgent" && r.priority === "Urgent");
  const filtered = base.filter(
    (r) =>
      matches(r, q) &&
      (!owner || owner === r.mentor) &&
      (!stage || stage === r.phase),
  );
  const list = filtered
    .filter((r) => inMode(r, mode))
    .sort((a, b) =>
      sort === "Priority"
        ? priorities.indexOf(b.priority) - priorities.indexOf(a.priority)
        : sort === "Due date"
          ? (a.due || "z").localeCompare(b.due || "z")
          : a.name.localeCompare(b.name),
    );
  const page = usePages(list, JSON.stringify([q, owner, stage, mode, sort]));
  return (
    <>
      <div className="segments">
        {choices.map((k) => (
          <button
            key={k}
            className={k === mode ? "chosen" : ""}
            onClick={() => choose(k)}
          >
            {k}
            <small>{filtered.filter((r) => inMode(r, k)).length}</small>
          </button>
        ))}
      </div>
      <section className={"card table crm " + (tab === 9 ? "board" : "")}>
        <div className="line tools">
          <label className="search">
            <Search />
            <input
              placeholder="Search name, ID or tag"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {tab === 8 && (
            <button
              disabled={busy || !list.length || list.length > 1000}
              onClick={() => showAssign(!assign)}
            >
              <UserRound />
              Assign mentor
            </button>
          )}
          <select
            aria-label="Filter by owner"
            value={owner}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All owners</option>
            {Array.from(new Set(rows.map((r) => r.mentor).filter(Boolean))).map(
              (k) => (
                <option key={k}>{k}</option>
              ),
            )}
          </select>
          {tab !== 9 && (
            <select
              aria-label="Filter by stage"
              value={stage}
              onChange={(e) => phase(e.target.value)}
            >
              <option value="">All stages</option>
              {stages.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          )}
          <select
            aria-label="Sort by"
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            {["Name", "Due date", "Priority"].map((k) => (
              <option key={k} value={k}>
                Sort by {k.toLowerCase()}
              </option>
            ))}
          </select>
          <small>{list.length} results</small>
        </div>
        {assign && (
          <div className="line selection">
            <strong>
              Assign all {list.length} filtered contacts across pages
            </strong>
            <input
              aria-label="Mentor name"
              placeholder="Mentor name"
              maxLength={100}
              value={mentor}
              onChange={(e) => setMentor(e.target.value)}
            />
            <button
              className="primary"
              disabled={
                !mentor.trim() || busy || !list.length || list.length > 1000
              }
              onClick={async () => {
                if (
                  await save("assign", {
                    mentor,
                    targets: list.map(({ sid, version }) => ({ sid, version })),
                  })
                ) {
                  showAssign(false);
                  setMentor("");
                }
              }}
            >
              Confirm assignment
            </button>
            <button onClick={() => showAssign(false)}>Cancel</button>
          </div>
        )}
        {tab === 9 ? (
          <div className="kanban">
            {stages.map((k) => (
              <Lane key={k} stage={k} rows={list} open={open} save={save} />
            ))}
          </div>
        ) : (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>Contact</th>
                    <th>Stage</th>
                    <th>Owner</th>
                    <th>Priority</th>
                    <th>Next action</th>
                    <th>Due date</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((r) => (
                    <tr key={r.sid} onClick={() => open(r)}>
                      <td>
                        <button className="person">
                          <ContactName r={r} />
                        </button>
                      </td>
                      <td>
                        <span
                          className={"badge phase" + stages.indexOf(r.phase)}
                        >
                          <i />
                          {r.phase}
                        </span>
                      </td>
                      <td>{r.mentor || "Unassigned"}</td>
                      <td>
                        <span className={"prio " + r.priority}>
                          {r.priority}
                        </span>
                      </td>
                      <td className="clip" title={r.nextAction}>
                        {r.nextAction || "—"}
                      </td>
                      <td>
                        <Due r={r} />
                      </td>
                      <td>
                        {tab === 10 ? (
                          <button
                            disabled={busy}
                            onClick={(e) => {
                              e.stopPropagation();
                              void save("save", {
                                ...r,
                                nextAction: "",
                                due: "",
                              });
                            }}
                          >
                            <Check />
                            Done
                          </button>
                        ) : (
                          <ChevronRight />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {page.controls}
            {!list.length && (
              <div className="empty">
                <CalendarClock />
                {tab === 10
                  ? "No matching follow-ups. Add a next action on a contact."
                  : "No contacts match this view."}
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
