import { withStorage } from "../../../lib/hosted";
import { classify } from "../../../lib/nemotron";
import { allowed, founder } from "../../../lib/auth";
import { NextRequest } from "next/server";
import {
  sources,
  practice,
  rehearse,
  contacts,
  timeline,
  updateContact,
  workspace,
  detail,
  ingest,
  preview,
  review,
  dispatch,
  validate,
} from "../../../lib/store";
import { parse, hash } from "../../../lib/workbook";
export const runtime = "nodejs";
const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
function fail(e: unknown) {
  return json(
    {
      error:
        e instanceof Error && e.constructor === Error && !("code" in e)
          ? e.message
          : "Unable to process this request.",
    },
    400,
  );
}
async function handleGET(req: NextRequest) {
  if (!allowed(req)) return json({ error: "Local workspace only." }, 403);
  if (founder(req)?.role !== "Founder")
    return json({ error: "Sign in required." }, 401);
  const params = req.nextUrl.searchParams,
    w = params.get("week") || "";
  try {
    if (params.has("practice"))
      return json(await practice(params.get("practice")!, w));
    if (params.has("contacts")) return json(await contacts());
    if (params.has("sid")) return json(await timeline(params.get("sid")!));
    return json(
      params.has("id")
        ? await detail(w, Number(params.get("id")))
        : await workspace(w),
    );
  } catch (e) {
    return fail(e);
  }
}
async function handlePOST(req: NextRequest) {
  if (!allowed(req) || !req.headers.get("origin"))
    return json({ error: "Refresh your local workspace." }, 403);
  try {
    const user = founder(req);
    if (user?.role !== "Founder")
      return json({ error: "Sign in required." }, 401);
    if (Number(req.headers.get("content-length")) > 5200000)
      throw Error("File too large.");
    const form = await req.formData(),
      get = (k: string) => String(form.get(k) || "").trim();
    const w = get("week"),
      action = get("action"),
      who = user.name,
      tokens = form.getAll("token").map(String);
    validate(w);
    if (!who || who.length > 60) throw Error("Enter your reviewer name.");
    if (action === "practice") {
      const sid = get("sid"),
        input = JSON.parse(get("value"));
      let inferred = null;
      if (
        input.ai === true &&
        input.action === "reply" &&
        input.choice !== "No reply" &&
        typeof input.body === "string"
      ) {
        const current = await practice(sid, w),
          text = input.body.trim(),
          student = (await sources(w)).get(sid);
        const last = current.turns.at(-1);
        const privateFields = [student?.notes, student?.name, sid].filter(
          Boolean,
        ) as string[];
        if (
          !current.blocked &&
          last &&
          last.id === input.last &&
          current.rev === input.rev &&
          !privateFields.some((v) =>
            text.toLowerCase().includes(v.toLowerCase()),
          )
        )
          inferred = await classify(
            text,
            current.topic,
            current.step,
            current.turns.findLast((t) => t.side === "founder")?.body || "",
          );
      }
      return json({ ...(await rehearse(sid, w, input, inferred)), inferred });
    }
    if (["create", "save", "log", "assign"].includes(action)) {
      await updateContact(w, who, action, JSON.parse(get("value")));
      return json({
        message: action === "log" ? "Activity logged" : "Contact saved",
      });
    }
    const file = form.get("file");
    if (file instanceof File) {
      const bytes = Buffer.from(await file.arrayBuffer()),
        entries = await parse(bytes);
      if (action === "preview")
        return json({ plan: await preview(w, entries), digest: hash(bytes) });
      if (action !== "import" || get("digest") !== hash(bytes))
        throw Error("Preview this file before importing.");
      return json({
        message:
          (await ingest(w, entries, hash(bytes), who)) + " drafts changed",
      });
    }
    if (action === "dispatch") {
      let count = 0;
      for (const t of new Set(tokens))
        if ((await dispatch(w, who, t)) === "simulated") count++;
      return json({
        count,
        message: count + " simulated · " + (tokens.length - count) + " skipped",
      });
    }
    await review(w, who, tokens, action, get("value"));
    return json({
      message:
        action === "approve" ? tokens.length + " approved" : "Changes saved",
    });
  } catch (e) {
    return fail(e);
  }
}

export const GET = withStorage(handleGET, "workspace");

export const POST = withStorage(handlePOST, "workspace");
