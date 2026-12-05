import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { CONNECT_MESSAGES, loadGmailView } from "@/lib/gmail-accounts";
import { oauthConfigured } from "@/lib/gmail-oauth";
import Link from "next/link";
import { listStores, watchedStores } from "@/lib/stores";
import { ConfirmAction } from "@/app/confirm-action";
import { OneTimeNote } from "@/app/one-time-note";
import { disconnectGmailAction } from "./actions";

type Props = { searchParams: Promise<{ msg?: string }> };

export default async function GmailPage({ searchParams }: Props) {
  await connection();
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const admin = isAdmin(email, process.env.ADMIN_EMAILS);
  const view = await loadGmailView(getDb(), email);
  const watched = watchedStores(await listStores(getDb()));
  const message = CONNECT_MESSAGES[(await searchParams).msg ?? ""];
  return (
    <main>
      {/* After the Google round trip history has an extra copy of this page, so link instead of going back. */}
      <BackLink href={admin ? "/settings" : "/"} noHistory={Boolean(message)} />
      <header className="room-header" data-paint="sky">
        <h1>מייל</h1>
        <p>חשבוניות מהמייל שלך, רק משולחים של חנויות</p>
      </header>

      {message && <OneTimeNote text={message} cleanPath="/settings/gmail" className="copy-status" />}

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
            <ConfirmAction action={disconnectGmailAction} label="נתק" question="לנתק את המייל? קבלות חדשות לא ייקלטו" confirmLabel="נתק" />
          )}
        </>
      ) : (
        <p>החיבור לגוגל לא מוגדר.</p>
      )}
      <section data-testid="gmail-senders">
        {watched.length === 0 ? (
          <p>
            אין שולחים מוגדרים.{" "}
            {admin && <Link href="/settings/stores">מוסיפים שולח במקומות הקנייה&nbsp;←</Link>}
          </p>
        ) : (
          <>
            <p>קורא מיילים מ:</p>
            <ul className="learn-list">
              {watched.map((s) => (
                <li key={s.id}>
                  {admin ? (
                    <Link href={`/settings/stores/${s.id}`} className="learn-row">
                      <strong>{s.name} ←</strong>
                      <small>{s.senders.join(", ")}</small>
                    </Link>
                  ) : (
                    <div className="learn-row">
                      <strong>{s.name}</strong>
                      <small>{s.senders.join(", ")}</small>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <p><small>האפליקציה קוראת רק מיילים מהשולחים שהוגדרו בחנויות, ולא שומרת שום דבר אחר.</small></p>
      <p><small><Link href="/privacy">פרטיות</Link></small></p>
      {view.state === "none" && (
        <p><small>גוגל תציג &quot;האפליקציה לא מאומתת&quot;: לוחצים &quot;מתקדם&quot; ואז &quot;המשך&quot;.</small></p>
      )}
    </main>
  );
}
