import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { getPhotoStore } from "@/lib/photo-store-server";
import { attachReceiptPhoto, receiptPhotoFile } from "@/lib/receipt-history";

/** The photo of a saved receipt. The proxy already requires login for this path. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const file = await receiptPhotoFile(getDb(), getPhotoStore(), (await ctx.params).id);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(file.bytes), {
    headers: { "content-type": file.contentType, "cache-control": "private, max-age=31536000, immutable" },
  });
}

/** The phone sends the (shrunk) photo right after "שמירה": the raw body, once per receipt. */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await auth())?.user?.email) return new Response(null, { status: 401 });
  const bytes = new Uint8Array(await req.arrayBuffer());
  const result = await attachReceiptPhoto(getDb(), getPhotoStore(), (await ctx.params).id, bytes, req.headers.get("content-type"));
  return new Response(null, { status: result.ok ? 204 : result.status });
}
