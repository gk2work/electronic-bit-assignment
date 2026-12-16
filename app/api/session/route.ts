import { withStorage } from "../../../lib/hosted";
import { NextRequest, NextResponse } from "next/server";
import {
  allowed,
  authenticate,
  founder,
  lifetime,
  needsSetup,
  revoke,
  sessionCookie,
} from "../../../lib/auth";
export const runtime = "nodejs";
function json(value: unknown, status = 200) {
  return NextResponse.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
function handleGET(req: NextRequest) {
  if (!allowed(req)) return json({}, 403);
  return json({ user: founder(req), setup: needsSetup() });
}
async function handlePOST(req: NextRequest) {
  if (!allowed(req) || Number(req.headers.get("content-length")) > 4096)
    return json({}, 403);
  const data = await req.json().catch(() => null);
  const cookie = {
    httpOnly: true,
    sameSite: "strict" as const,
    path: "/api",
    secure: process.env.VERCEL === "1" || req.nextUrl.protocol === "https:",
  };
  if (data?.action === "logout") {
    revoke(req.cookies.get(sessionCookie)?.value || "");
    const res = json({ ok: true });
    res.cookies.set(sessionCookie, "", { ...cookie, maxAge: 0 });
    return res;
  }
  if (typeof data?.password !== "string" || typeof data?.code !== "string")
    return json({ error: "Enter your password." }, 400);
  try {
    const setup = needsSetup();
    const token = authenticate(data.password, data.code.trim());
    if (!token)
      return json(
        { error: setup ? "Invalid setup code." : "Incorrect password." },
        401,
      );
    const res = json({ ok: true });
    res.cookies.set(sessionCookie, token, { ...cookie, maxAge: lifetime });
    return res;
  } catch (e) {
    const message = (e as Error).message;
    return json(
      {
        error: /^(Too many|Choose a password)/.test(message)
          ? message
          : "Unable to sign in. Please retry.",
      },
      400,
    );
  }
}

export const GET = withStorage(handleGET, "session");

export const POST = withStorage(handlePOST, "session");
