"use client";
import { useState, useEffect, type ReactNode } from "react";
import {
  CircuitBoard,
  ArrowRight,
  LockKeyhole,
  ShieldCheck,
  Eye,
  EyeOff,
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
  if (!response.ok) throw Error(data.error || "Open this app on localhost.");
  return data;
}
export function FounderGate({ children }: { children: ReactNode }) {
  const [mode, set] = useState("loading"),
    [error, report] = useState(""),
    [busy, lock] = useState(false),
    [visible, show] = useState(false);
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
            <h1>{setup ? "Activate founder access" : "Welcome back"}</h1>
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
                const fd = new FormData(e.currentTarget);
                report("");
                lock(true);
                try {
                  if (setup && fd.get("password") !== fd.get("confirm"))
                    throw Error("Passwords do not match.");
                  await session({
                    password: fd.get("password"),
                    code: fd.get("code") || "",
                  });
                  show(false);
                  set("signed");
                } catch (e) {
                  report((e as Error).message);
                } finally {
                  lock(false);
                }
              }}
            >
              {setup && (
                <label>
                  One-time setup code
                  <input name="code" required autoComplete="one-time-code" />
                  <small>
                    Open <code>data/auth/setup-code.txt</code> in your local
                    project. This code expires after activation.
                  </small>
                </label>
              )}
              <label>
                {setup ? "Create password" : "Password"}
                <span className="pass">
                  <input
                    type={visible ? "text" : "password"}
                    name="password"
                    autoComplete={setup ? "new-password" : "current-password"}
                    required
                    minLength={setup ? 12 : 1}
                    maxLength={256}
                    placeholder={
                      setup ? "At least 12 characters" : "Enter your password"
                    }
                  />
                  <button
                    type="button"
                    aria-label="Toggle password"
                    onClick={() => show(!visible)}
                  >
                    {visible ? <EyeOff /> : <Eye />}
                  </button>
                </span>
              </label>
              {setup && (
                <label>
                  Confirm password
                  <input
                    type="password"
                    name="confirm"
                    autoComplete="new-password"
                    required
                  />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={busy}>
                {setup ? "Activate and sign in" : "Sign in"}
                <ArrowRight />
              </button>
            </form>
            <small>
              <LockKeyhole /> Private local workspace · Founder access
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
