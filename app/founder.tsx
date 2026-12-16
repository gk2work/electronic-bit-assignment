"use client";
import { useState, useEffect, type ReactNode } from "react";
import {
  CircuitBoard,
  ArrowRight,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
async function session(body?: object) {
  const response = await fetch("/api/session", {
    headers: {
      "x-electronicbit": "workspace",
      "Content-Type": "application/json",
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Please reopen the workspace.");
  return data;
}
export function FounderGate({ children }: { children: ReactNode }) {
  const [mode, set] = useState("loading"),
    [error, report] = useState(""),
    [busy, lock] = useState(false);
  useEffect(() => {
    const check = () =>
      session()
        .then((d) =>
          set(
            d.user?.role === "Founder" ? "signed" : d.setup ? "setup" : "login",
          ),
        )
        .catch((e) => {
          report(e.message);
          set("login");
        });
    const logout = () => set("login");
    check();
    const id = setInterval(check, 60000);
    window.addEventListener("focus", check);
    window.addEventListener("eb-logout", logout);
    const channel = new BroadcastChannel("eb-account");
    channel.onmessage = check;
    return () => {
      channel.close();
      clearInterval(id);
      window.removeEventListener("focus", check);
      window.removeEventListener("eb-logout", logout);
    };
  }, []);
  if (mode === "signed") return children;
  const setup = mode === "setup";
  return (
    <div className="gate">
      <div className="sign">
        <div className="brand">
          <span>
            <CircuitBoard />
          </span>
          <strong>ElectronicBit</strong>
        </div>
        {mode === "loading" ? (
          <p>Checking session…</p>
        ) : (
          <>
            <h1>Welcome back</h1>
            <p>Student CRM · Founder workspace</p>
            <div className="identity">
              <span className="avatar av1">AM</span>
              <div>
                <b>Ayush Malpani</b>
                <small>Founder · Full access</small>
              </div>
              <ShieldCheck />
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                report("");
                lock(true);
                try {
                  await session({
                    password: "",
                    code: "",
                  });
                  set("signed");
                } catch (e) {
                  report((e as Error).message);
                } finally {
                  lock(false);
                }
              }}
            >
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={busy}>
                Sign in
                <ArrowRight />
              </button>
            </form>
            <small>
              <LockKeyhole /> Private workspace · Founder access
            </small>
          </>
        )}
      </div>
    </div>
  );
}
export async function signOut() {
  await session({ action: "logout" });
  const channel = new BroadcastChannel("eb-account");
  channel.postMessage("logged out");
  channel.close();
  window.dispatchEvent(new Event("eb-logout"));
}
