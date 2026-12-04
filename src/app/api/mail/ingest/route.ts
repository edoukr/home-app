import { getDb } from "@/lib/db";
import { ingestMail, logIngest, keyMatches, KEY_HEADER, MAX_BODY_CHARS } from "@/lib/mail-ingest";
import { processReceipts } from "@/lib/receipts";

// Public in the proxy: this route checks X-Ingest-Key itself.
export async function POST(request: Request) {
  if (!keyMatches(request.headers.get(KEY_HEADER))) return Response.json({ ok: false }, { status: 401 });
  const raw = await request.text();
  if (raw.length > MAX_BODY_CHARS * 4) return Response.json({ ok: false, result: "invalid" }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, result: "invalid" }, { status: 400 });
  }
  const db = getDb();
  const startedAt = new Date();
  const result = await ingestMail(db, body);
  await logIngest(db, body, result, startedAt);
  if (result === "invalid") return Response.json({ ok: false, result }, { status: 400 });
  // No model yet: this only retries bank matching for receipts that are already parsed.
  if (result === "saved") await processReceipts(db, undefined);
  return Response.json({ ok: true, result });
}
