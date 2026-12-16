import { webhook } from "../../../../lib/whatsapp";
export const runtime = "nodejs";
export function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  if (
    process.env.EB_SYNTHETIC === "1" ||
    !process.env.WA_VERIFY_TOKEN ||
    p.get("hub.mode") !== "subscribe" ||
    p.get("hub.verify_token") !== process.env.WA_VERIFY_TOKEN
  )
    return new Response(null, { status: 403 });
  return new Response(p.get("hub.challenge"), {
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  });
}
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length")) > 1000000)
    return new Response(null, { status: 413 });
  try {
    const reader = req.body?.getReader();
    if (!reader) return new Response(null, { status: 400 });
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 1000000) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      chunks.push(value);
    }
    const bytes = Buffer.concat(chunks);
    return new Response(null, {
      status:
        bytes.length <= 1000000 &&
        (await webhook(bytes, req.headers.get("x-hub-signature-256") || ""))
          ? 200
          : 403,
    });
  } catch (error) {
    return new Response(null, {
      status: error instanceof SyntaxError ? 400 : 503,
    });
  }
}
