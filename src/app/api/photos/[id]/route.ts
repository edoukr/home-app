import { getDb } from "@/lib/db";
import { getPhotoFile } from "@/lib/project-photos";
import { getPhotoStore } from "@/lib/photo-store-server";

/** Photo bytes. The proxy already requires login for this path. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const thumb = new URL(req.url).searchParams.get("size") === "thumb";
  const file = await getPhotoFile(getDb(), getPhotoStore(), (await ctx.params).id, thumb);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(file.bytes), {
    headers: { "content-type": file.contentType, "cache-control": "private, max-age=31536000, immutable" },
  });
}
