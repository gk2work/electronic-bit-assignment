export const states = [
  "Ahead",
  "On Track",
  "Behind",
  "Stalled",
  "Needs review",
];
export type Progress = {
  sid: string;
  name: string;
  role: string;
  stage: string;
  done: string[] | null;
  pending: string[] | null;
  step: string;
  state: string;
  status: string;
  issues: string[];
  error: string | null;
};
export type Student = Progress & {
  id: number;
  row: number;
  mask: string;
  contactHold: boolean;
  rev: number;
  review: string;
  body: string;
  reviewer: string;
  reason: string;
  at: string;
  delivery: string;
  consent: string;
  token: string;
  exclude: string[];
  target: string;
  task: string;
  owner: string;
  resolved: number;
  consentSource: string;
};
export type Workspace = {
  synthetic: boolean;
  week: string;
  weeks: string[];
  students: Student[];
  imports: { id: number; digest: string; at: string }[];
  events: { action: string; actor: string; at: string }[];
  attempts: {
    sid: string;
    rev: number;
    receipt: string;
    state: string;
    body: string;
    at: number;
  }[];
};
export type Detail = {
  notes: string;
  history: {
    week: string;
    state: string;
    done: number | null;
    delivery: string;
  }[];
};
export type Preview = {
  row: number;
  sid: string;
  name: string;
  state: string;
  issues: string[];
  change: string;
  mask: string;
  done: number | null;
  pending: number | null;
};
export function shift(w: string, d: number) {
  const t = new Date(w + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
}
export function current() {
  const w = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  return shift(w, -((new Date(w).getUTCDay() + 6) % 7));
}

export const stages = ["New", "In contact", "Mentoring", "Completed"] as const;
export const priorities = ["Normal", "High", "Urgent"] as const;
export type Contact = {
  sid: string;
  name: string;
  role: string;
  email?: string;
  crmMask?: string;
  mentor: string;
  phase: (typeof stages)[number];
  priority: (typeof priorities)[number];
  tag: string;
  due: string;
  nextAction: string;
  version: number;
  week: string | null;
  snapshot: number | null;
  progress: string;
  mask: string;
  consent: string;
};
export type Interaction = {
  kind: string;
  description: string;
  actor: string;
  at: string;
};
export function istToday() {
  return new Date(Date.now() + 19800000).toISOString().slice(0, 10);
}

export type ContactUpdate = Partial<Contact> & {
  kind?: string;
  description?: string;
  mobile?: string;
  targets?: { sid: string; version: number }[];
};
