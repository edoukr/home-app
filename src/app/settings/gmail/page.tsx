import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { CONNECT_MESSAGES, loadGmailView } from "@/lib/gmail-accounts";
import { oauthConfigured } from "@/lib/gmail-oauth";
import Link from "next/link";
import { withFrom } from "@/lib/nav";
import { ManageRow } from "../manage-row";
import { listStores, watchedStores } from "@/lib/stores";
import { ConfirmAction } from "@/app/confirm-action";
import { OneTimeNote } from "@/app/one-time-note";
import { disconnectGmailAction } from "./actions";

type Props = { searchParams: Promise<{ msg?: string }> };

export default async function GmailPage({ searchParams }: Props) {
  await connection();
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const view = await loadGmailView(getDb(), email);
  const watched = watchedStores(await listStores(getDb()));
  const message = CONNECT_MESSAGES[(await searchParams).msg ?? ""];
  return (
    <main>
      {/* After the Google round trip history has an extra copy of this page, so link instead of going back. */}
      <BackLink href="/settings" noHistory={Boolean(message)} />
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
        </>
      ) : (
        <p>החיבור לגוגל לא מוגדר.</p>
      )}
      <section data-testid="gmail-senders">
        {watched.length === 0 ? (
          <p>
            אין שולחים מוגדרים.{" "}
            <Link href={withFrom("/settings/stores", "/settings/gmail")}>מוסיפים שולח במקומות הקנייה&nbsp;←</Link>
          </p>
        ) : (
          <>
            <p>קורא מיילים מ:</p>
            <ul className="manage-list">
              {watched.map((s) => (
                <ManageRow
                  key={s.id}
                  ltrText
                  line={{ key: s.id, title: s.name, text: s.senders.join(", "), href: withFrom(`/settings/stores/${s.id}`, "/settings/gmail"), failed: false }}
                />
              ))}
            </ul>
          </>
        )}
      </section>
      <p><small>האפליקציה קוראת רק מיילים מהשולחים שהוגדרו בחנויות, ולא שומרת שום דבר אחר.</small></p>
      {oauthConfigured() && view.state !== "none" && (
        <ConfirmAction action={disconnectGmailAction} label="נתק את המייל" question="לנתק את המייל? קבלות חדשות לא ייקלטו" confirmLabel="כן, לנתק" />
      )}
      <p><small><Link href="/privacy">פרטיות</Link></small></p>
      {view.state === "none" && (
        <p><small>גוגל תציג &quot;האפליקציה לא מאומתת&quot;: לוחצים &quot;מתקדם&quot; ואז &quot;המשך&quot;.</small></p>
      )}
    </main>
  );
}
