import { auth } from "@/auth";
import { CAPTURE_ERRORS, understandAudio } from "@/lib/capture";
import { geminiMediaModel } from "@/lib/gemini";
import { loadSmartHome } from "@/lib/smart-home";
import { houseNow } from "@/lib/voice-home";

/**
 * A recording goes in (the raw body), what we understood comes out. Shopping and expenses
 * wait for the person to confirm; smart-home commands run at once and come back with an undo.
 */
export async function POST(request: Request) {
  if (!(await auth())?.user?.email) return Response.json({ error: CAPTURE_ERRORS.login }, { status: 401 });
  const [bytes, view] = await Promise.all([request.arrayBuffer(), houseNow(() => loadSmartHome())]);
  const reply = await understandAudio(geminiMediaModel(), bytes, request.headers.get("content-type"), view && { view });
  return Response.json(reply.body, { status: reply.status });
}
