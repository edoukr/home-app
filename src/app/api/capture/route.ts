import { auth } from "@/auth";
import { CAPTURE_ERRORS, understandAudio } from "@/lib/capture";
import { geminiMediaModel } from "@/lib/gemini";

/** A recording goes in (the raw body), what we understood comes out. Nothing is saved until the person confirms. */
export async function POST(request: Request) {
  if (!(await auth())?.user?.email) return Response.json({ error: CAPTURE_ERRORS.login }, { status: 401 });
  const reply = await understandAudio(geminiMediaModel(), await request.arrayBuffer(), request.headers.get("content-type"));
  return Response.json(reply.body, { status: reply.status });
}
