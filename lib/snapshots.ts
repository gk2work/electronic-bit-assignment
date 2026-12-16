import { AsyncLocalStorage } from "node:async_hooks";
import type { DatabaseSync } from "node:sqlite";
export const hosted = process.env.VERCEL === "1";
export const snapshots = new AsyncLocalStorage<{
  auth: DatabaseSync;
  crm?: DatabaseSync;
}>();
export function snapshotConnection(key: "auth" | "crm") {
  const db = snapshots.getStore()?.[key];
  if (!db) throw Error("Hosted request context required");
  return db;
}
