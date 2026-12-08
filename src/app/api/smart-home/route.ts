import { auth } from "@/auth";
import { loadSmartHome } from "@/lib/smart-home";

/** The page polls this while it is open, so a light switched by hand shows up. */
export async function GET() {
  if (!(await auth())?.user) return Response.json({ ok: false, reason: "session" }, { status: 401 });
  return Response.json(await loadSmartHome(), { headers: { "cache-control": "no-store" } });
}
