import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";
import type { NextRequest } from "next/server";
import { allowed, founder } from "./auth";
import { hosted, snapshots } from "./snapshots";

type Handler = (req: NextRequest) => Response | Promise<Response>;
async function snapshot(
  key: string,
  write: boolean,
  fn: (db: DatabaseSync) => Promise<Response>,
) {
  const object = await get(key, { access: "private", useCache: false });
  if (!object || object.statusCode !== 200 || !object.blob.etag)
    throw Error("Missing demo storage");
  const bytes = Buffer.from(await new Response(object.stream).arrayBuffer());
  const dir = mkdtempSync(join(tmpdir(), "eb-"));
  const path = join(dir, "request.sqlite");
  try {
    writeFileSync(path, bytes, { mode: 0o600 });
    const db = new DatabaseSync(path, { readOnly: !write });
    let result: Response;
    try {
      result = await fn(db);
    } finally {
      db.close();
    }
    if (write) {
      const updated = readFileSync(path);
      if (!updated.equals(bytes)) {
        await put(key, updated, {
          access: "private",
          addRandomSuffix: false,
          allowOverwrite: true,
          // The download proxy can mark the original Blob ETag as weak.
          ifMatch: object.blob.etag.replace(/^W\//, ""),
        });
      }
    }
    return result;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export function withStorage(
  handler: Handler,
  kind: "session" | "workspace" | "integrations",
) {
  return async (req: NextRequest) => {
    if (!hosted) return handler(req);
    if (!allowed(req) || process.env.EB_SYNTHETIC !== "1")
      return Response.json(
        { error: "Untrusted origin or demo unavailable." },
        { status: 403 },
      );
    try {
      return await snapshot(
        "founder.sqlite",
        kind === "session" && req.method === "POST",
        async (auth) =>
          snapshots.run({ auth }, async () => {
            if (kind === "session") return handler(req);
            if (!founder(req))
              return Response.json(
                { error: "Sign in required." },
                { status: 401 },
              );
            return snapshot(
              "demo.sqlite",
              kind === "workspace" && req.method === "POST",
              async (crm) =>
                snapshots.run({ auth, crm }, async () => handler(req)),
            );
          }),
      );
    } catch (err) {
      const conflict = err instanceof BlobPreconditionFailedError;
      console.error(
        "Hosted storage request failed",
        kind,
        err instanceof Error ? err.name : "unknown",
      );
      return Response.json(
        {
          error: conflict
            ? "Another change was saved. Refresh and try again."
            : "Demo storage unavailable. Please retry.",
        },
        {
          status: conflict ? 409 : 503,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }
  };
}
