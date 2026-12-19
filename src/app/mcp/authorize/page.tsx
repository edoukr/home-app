import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { parseAuthorizeRequest } from "@/lib/mcp-oauth";
import { decideAction } from "./actions";

export const metadata = { title: "חיבור Claude · בית" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Consent for the MCP connector: Claude asks to read and change the house data. */
export default async function AuthorizePage({ searchParams }: Props) {
  const params = await searchParams;
  const email = (await auth())?.user?.email;
  if (!email) {
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (typeof v === "string") query.set(k, v);
    redirect(`/login?next=${encodeURIComponent(`/mcp/authorize?${query.toString()}`)}`);
  }
  const parsed = await parseAuthorizeRequest(getDb(), params);
  return (
    <main>
      <header className="room-header" data-paint="sky">
        <h1>חיבור Claude</h1>
      </header>
      {parsed.ok ? (
        <form action={decideAction} className="mcp-consent">
          <p>Claude יוכל לקרוא ולשנות את נתוני הבית: רשימת קניות, מלאי, ארוחות ומטלות.</p>
          <p>
            מחובר בתור <bdi>{email}</bdi>. הגישה חוזרת אל <bdi>{new URL(parsed.request.redirectUri).host}</bdi>.
          </p>
          <input type="hidden" name="client_id" value={parsed.request.clientId} />
          <input type="hidden" name="redirect_uri" value={parsed.request.redirectUri} />
          <input type="hidden" name="response_type" value="code" />
          <input type="hidden" name="code_challenge" value={parsed.request.challenge} />
          <input type="hidden" name="code_challenge_method" value="S256" />
          <input type="hidden" name="state" value={parsed.request.state} />
          <button type="submit" name="decision" value="allow" className="button">לאשר</button>
          <button type="submit" name="decision" value="deny" className="button button-quiet">לא עכשיו</button>
        </form>
      ) : (
        <p className="error" role="alert">{parsed.error}</p>
      )}
    </main>
  );
}
