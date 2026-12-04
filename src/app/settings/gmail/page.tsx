import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { CONNECT_MESSAGES, loadGmailView } from "@/lib/gmail-accounts";
import { oauthConfigured } from "@/lib/gmail-oauth";
import { disconnectGmailAction } from "./actions";

type Props = { searchParams: Promise<{ msg?: string }> };

export default async function GmailPage({ searchParams }: Props) {
  await connection();
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const view = await loadGmailView(getDb(), email);
  const message = CONNECT_MESSAGES[(await searchParams).msg ?? ""];
  return (
    <main>
      <Link href="/settings" className="back">→ ניהול</Link>
      <header className="room-header" data-paint="sky">
        <h1>Gmail</h1>
        <p>חשבוניות מהמייל שלך, רק משולחים של חנויות</p>
      </header>

      {message && <p className="copy-status" role="status">{message}</p>}

      <p className="sync-status" data-testid="gmail-status" data-state={view.state}>{view.text}</p>

      {view.backfill && <p data-testid="gmail-backfill"><small>{view.backfill}</small></p>}

      {oauthConfigured() ? (
        <>
          {view.state !== "connected" && (
            <form action="/api/gmail/connect" method="get">
              <button type="submit" className="button">{view.state === "reauth" ? "חבר מחדש" : "חבר Gmail"}</button>
            </form>
          )}
          {view.state !== "none" && (
            <form action={disconnectGmailAction}>
              <button type="submit" className="button button-quiet">נתק</button>
            </form>
          )}
        </>
      ) : (
        <p>החיבור לגוגל לא מוגדר.</p>
      )}
      <p><small>האפליקציה קוראת רק מיילים מהשולחים שהוגדרו בחנויות, ולא שומרת שום דבר אחר.</small></p>
      {view.state === "none" && (
        <p><small>גוגל תציג &quot;האפליקציה לא מאומתת&quot;: לוחצים &quot;מתקדם&quot; ואז &quot;המשך&quot;.</small></p>
      )}
    </main>
  );
}
