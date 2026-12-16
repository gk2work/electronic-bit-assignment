import { hosted, snapshotConnection } from "./snapshots";
import {
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  chmodSync,
} from "node:fs";
import { join } from "node:path";
import type { NextRequest } from "next/server";

const dir = process.env.EB_AUTH_DIR || "data/auth";
const path = join(dir, "founder.sqlite");
const invite = join(dir, "setup-code.txt");
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const derive = (password: string, salt: string) =>
  scryptSync(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
export const account = { name: "Ayush Malpani", role: "Founder" } as const;
export const sessionCookie = "eb_founder";
export const lifetime = 8 * 60 * 60;
let connection: DatabaseSync | undefined;
function database() {
  if (hosted) return snapshotConnection("auth");
  if (connection) return connection;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  chmodSync(path, 0o600);
  db.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS founder(id INTEGER PRIMARY KEY CHECK(id=1),salt TEXT,hash TEXT,failed INTEGER DEFAULT 0,blocked INTEGER DEFAULT 0);
 INSERT OR IGNORE INTO founder(id) VALUES(1);
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,expires INTEGER);`);
  connection = db;
  return db;
}
function row() {
  return database()
    .prepare("SELECT * FROM founder WHERE id=1")
    .get() as unknown as {
    hash: string | null;
    salt: string;
    failed: number;
    blocked: number;
  };
}
export function needsSetup() {
  if (row().hash) return false;
  if (hosted) throw Error("Hosted account requires provisioning");
  try {
    writeFileSync(invite, randomBytes(18).toString("base64url") + "\n", {
      mode: 0o600,
      flag: "wx",
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return true;
}
export function authenticate(password: string, code: string) {
  const db = database();
  db.exec("BEGIN IMMEDIATE");
  try {
    const user = row();
    if (user.blocked > Date.now())
      throw Error("Too many attempts. Try again in one minute.");
    if (
      !user.hash &&
      (password.length < 12 ||
        password.trim().length < 12 ||
        password.length > 256)
    )
      throw Error("Choose a password of 12 to 256 characters.");
    const valid = user.hash
      ? password.length <= 256 &&
        timingSafeEqual(
          derive(password, user.salt),
          Buffer.from(user.hash, "hex"),
        )
      : !!code &&
        timingSafeEqual(
          Buffer.from(digest(code)),
          Buffer.from(digest(readFileSync(invite, "utf8").trim())),
        );
    if (!valid) {
      db.prepare("UPDATE founder SET failed=?,blocked=? WHERE id=1").run(
        (user.failed + 1) % 5,
        user.failed >= 4 ? Date.now() + 60000 : 0,
      );
      db.exec("COMMIT");
      return null;
    }
    if (!user.hash) {
      const salt = randomBytes(24).toString("hex");
      db.prepare("UPDATE founder SET salt=?,hash=? WHERE id=1").run(
        salt,
        derive(password, salt).toString("hex"),
      );
    }
    db.exec("UPDATE founder SET failed=0,blocked=0 WHERE id=1");
    const token = randomBytes(32).toString("base64url");
    db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
    db.prepare("INSERT INTO sessions VALUES(?,?)").run(
      digest(token),
      Date.now() + lifetime * 1000,
    );
    db.exec("COMMIT");
    if (!user.hash) rmSync(invite, { force: true });
    return token;
  } catch (e) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw e;
  }
}
export function founder(req: NextRequest) {
  const token = req.cookies.get(sessionCookie)?.value;
  if (
    !token ||
    !database()
      .prepare("SELECT 1 FROM sessions WHERE hash=? AND expires>?")
      .get(digest(token), Date.now())
  )
    return null;
  return account;
}
export function revoke(token: string) {
  database().prepare("DELETE FROM sessions WHERE hash=?").run(digest(token));
}
export function allowed(req: NextRequest) {
  const host = req.headers.get("host");
  if (hosted) {
    const hosts = [
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
      process.env.VERCEL_URL,
      process.env.VERCEL_BRANCH_URL,
      "electronic-bit-assignment.vercel.app",
    ];
    return (
      !!host &&
      hosts.includes(host) &&
      req.headers.get("x-electronicbit") === "workspace" &&
      ((req.method === "GET" && !req.headers.has("origin")) ||
        req.headers.get("origin") === "https://" + host)
    );
  }
  return (
    /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host || "") &&
    req.headers.get("x-electronicbit") === "workspace" &&
    ((req.method === "GET" && !req.headers.has("origin")) ||
      req.headers.get("origin") === "http://" + host)
  );
}
