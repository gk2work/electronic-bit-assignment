import { withStorage } from "../../../lib/hosted";
import { storage } from "../../../lib/database";
import { shift } from "../../../lib/types";
import type { NextRequest } from "next/server";
import { allowed, founder } from "../../../lib/auth";
import { aiConfig, personalize, testAI } from "../../../lib/nemotron";
import { lastRun, readSource, sync } from "../../../lib/source";
import {
  inbox,
  analyzeReply,
  manage,
  reply,
  practiceInbox,
  prepareWA,
  providerHistory,
  sendWA,
  waConfig,
} from "../../../lib/whatsapp";
import { preview, roster, sources, validate } from "../../../lib/store";
export const runtime = "nodejs";
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
async function handlePOST(req: NextRequest) {
  if (!allowed(req)) return json({ error: "Local access only." }, 403);
  const user = founder(req);
  if (user?.role !== "Founder")
    return json({ error: "Sign in required." }, 401);
  try {
    const { week, action, token, digest, confirm, phrase, event, body } =
      await req.json();
    validate(week);
    const demo = process.env.EB_SYNTHETIC === "1";
    if (action === "inbox")
      return json({
        ...(await inbox(week)),
        practice: await practiceInbox(week),
      });
    if (action === "status")
      return json({
        storage,
        ai: aiConfig(),
        source: demo ? "demo" : process.env.EB_SOURCE || "workbook",
        scheduled: !demo && process.env.EB_AUTO_SYNC === "1",
        last: await lastRun(),
        wa: waConfig(),
        ...(await providerHistory(week)),
      });
    if (demo)
      return json(
        { error: "External services are disabled in this demo." },
        403,
      );
    if (
      action === "analyze" &&
      typeof event === "string" &&
      phrase === "ANALYZE"
    )
      return json(await analyzeReply(week, event, user.name));
    if (
      (action === "take" || action === "mentor") &&
      typeof event === "string"
    ) {
      await manage(week, event, user.name, action);
      return json({
        message: action === "take" ? "Assigned to Ayush" : "Mentor task opened",
      });
    }
    if (
      action === "reply" &&
      typeof event === "string" &&
      typeof body === "string" &&
      phrase === "SEND REPLY"
    )
      return json({
        message:
          "Provider reply · " + (await reply(week, event, body, user.name)),
      });
    if (action === "ai-test")
      return json({
        message: (await testAI())
          ? "Nemotron answered the synthetic check."
          : "Nemotron unavailable or unexpected answer. Offline rules remain available.",
      });
    if (action === "draft") {
      const record = (await roster(week)).find((r) => r.token === token);
      if (!record) throw Error("Refresh this draft.");
      return json(
        await personalize(
          (await sources(week)).get(record.sid)!,
          (await sources(shift(week, -7))).get(record.sid),
        ),
      );
    }
    if (action === "preview" || action === "sync") {
      const batch = await readSource(week);
      if (action === "preview")
        return json({
          digest: batch.digest,
          plan: await preview(week, batch.entries, batch.origin),
        });
      if (batch.digest !== digest)
        throw Error("The source changed. Preview again.");
      return json({
        message: (await sync(week, batch, user.name)) + " drafts changed",
      });
    }
    if (action === "prepare") return json(await prepareWA(week, token));
    if (
      action === "send" &&
      phrase === "SEND WHATSAPP" &&
      typeof confirm === "string"
    ) {
      const state = await sendWA(week, token, confirm, user.name);
      return json({ message: "Provider state · " + state });
    }
    return json({ error: "Invalid action or confirmation." }, 400);
  } catch (err) {
    return json(
      {
        error:
          err instanceof Error && err.constructor === Error && !("code" in err)
            ? err.message
            : "Integration request failed. Check configuration.",
      },
      400,
    );
  }
}

export const POST = withStorage(handlePOST, "integrations");
