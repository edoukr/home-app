import { auth } from "@/auth";
import { geminiMediaModel } from "@/lib/gemini";
import { PHOTO_ERRORS, understandPhoto } from "@/lib/receipt-photo";

/** A receipt photo goes in (the raw body), what we read comes out. Nothing is saved until the person confirms. */
export async function POST(request: Request) {
  if (!(await auth())?.user?.email) return Response.json({ error: PHOTO_ERRORS.login }, { status: 401 });
  const reply = await understandPhoto(geminiMediaModel(), await request.arrayBuffer(), request.headers.get("content-type"));
  return Response.json(reply.body, { status: reply.status });
}
