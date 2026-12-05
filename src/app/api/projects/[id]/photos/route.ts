import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { addProjectPhoto, type PhotoUpload } from "@/lib/project-photos";
import { getPhotoStore } from "@/lib/photo-store-server";
import { auth } from "@/auth";

/** Upload one resized photo: multipart with `stage` and `file`. The phone does the resizing. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const actor = (await auth())?.user?.email;
  if (!actor) return Response.json({ error: "צריך להתחבר מחדש" }, { status: 401 });
  const id = (await ctx.params).id;
  const form = await req.formData();
  const file = form.get("file");
  const thumb = form.get("thumb");
  const stage = String(form.get("stage") ?? "");
  const upload: PhotoUpload =
    file instanceof File
      ? {
          stage,
          type: file.type,
          bytes: new Uint8Array(await file.arrayBuffer()),
          thumb: thumb instanceof File ? new Uint8Array(await thumb.arrayBuffer()) : undefined,
        }
      : { stage, missing: true };
  const result = await addProjectPhoto(getDb(), getPhotoStore(), id, upload, undefined, actor);
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
  revalidatePath(`/projects/${id}`);
  return Response.json({ id: result.photo.id });
}
