import { auth, signOut } from "@/auth";
import { withFrom } from "@/lib/nav";
import Link from "next/link";
import { after } from "next/server";
import { getDb, type Db } from "@/lib/db";
import { loadFirstNames, loadMyName, touchLastSeen } from "@/lib/users";
import { loadHomeInfo } from "@/lib/home-info";
import { isAdmin, loadAdminBadge } from "@/lib/admin";
import { countPending, pendingText } from "@/lib/bank-inbox";
import { riseupConfigured } from "@/lib/riseup";
import { HOME_MESSAGES, loadConnectLine, loadReconnectLine } from "@/lib/gmail-accounts";
import { dismissConnectLineAction } from "./gmail-prompt-actions";
import { FloorPlan } from "./floor-plan";
import { OneTimeNote } from "./one-time-note";
import { VoiceCapture } from "./capture/voice-capture";
import { ReceiptPhoto } from "./capture/receipt-photo";

type Props = { searchParams: Promise<{ gmail?: string; mic?: string }> };

/** The reconnect line wins; the connect prompt only shows when there is nothing to reconnect. */
async function loadGmailLine(db: Db, email: string | null | undefined) {
  const reconnect = await loadReconnectLine(db, email);
  return { reconnect, connect: reconnect ? undefined : await loadConnectLine(db, email) };
}

async function loadAdminPart(db: Db, email: string) {
  const me = (await loadFirstNames(db, [email]))[email];
  return { badge: await loadAdminBadge(db, me) };
}

export default async function Home({ searchParams }: Props) {
  const session = await auth();
  const email = session?.user?.email;
  const db = getDb();
  // Nothing on screen needs it: write it after the page is sent.
  after(() => touchLastSeen(db, email));
  const admin = isAdmin(email, process.env.ADMIN_EMAILS);
  // Independent loads start together, so the page waits for the slowest one only.
  const [info, gmailLine, adminPart, pending, name, params] = await Promise.all([
    loadHomeInfo(db),
    loadGmailLine(db, email),
    admin && email ? loadAdminPart(db, email) : { badge: [] },
    admin && riseupConfigured() ? countPending(db) : 0,
    email ? loadMyName(db, email, session?.user?.name) : undefined,
    searchParams,
  ]);
  const { reconnect, connect } = gmailLine;
  const badge = adminPart.badge;
  const message = HOME_MESSAGES[params.gmail ?? ""];

  return (
    <main>
      <h1 className="greeting">{name ? `היי ${name}` : "היי"}</h1>
      <p className="home-date" data-testid="home-date">{info.date}</p>
      {reconnect && (
        <p className="home-last" data-testid="gmail-reconnect">
          {reconnect.text} · <a href={reconnect.href} className="text-button">{reconnect.linkText} ←</a>
        </p>
      )}
      {connect && (
        <div className="home-last" data-testid="gmail-connect">
          <a href={connect.href} className="text-button">{connect.text} ←</a>
          {" · "}
          <form action={dismissConnectLineAction} style={{ display: "inline" }}>
            <button type="submit" className="text-button">{connect.dismissText}</button>
          </form>
        </div>
      )}
      {message && <OneTimeNote text={message} cleanPath="/" />}
      <p className="lede">לאיזה חדר נכנסים?</p>
      <FloorPlan info={info.rooms} meal={info.meal} />
      {pending > 0 && (
        <Link href="/expenses/inbox" className="inbox-strip" data-testid="home-inbox-strip">
          <span>{pendingText(pending)}</span>
          <span aria-hidden="true">←</span>
        </Link>
      )}
      <VoiceCapture open={params.mic === "1"} />
      <ReceiptPhoto />
      <div className="home-actions">
        <Link href={withFrom("/expenses/new", "/")} className="button">+ הוספת הוצאה</Link>
        <Link href={withFrom("/inventory/shopping", "/")} className="button button-quiet">רשימת קניות</Link>
      </div>
      {info.lastExpense && <p className="home-last home-last-one" data-testid="last-expense">{info.lastExpense}</p>}
      <div className="home-footer">
        {admin && (
          <span className="admin-links">
            <Link href="/settings" className="text-button">ניהול</Link>
            {badge.length > 0 && (
              <span data-testid="admin-badge" style={{ display: "contents" }}>
                {badge.map((b) => (
                  <Link key={b.text} href={b.href} className="admin-badge">{b.text}</Link>
                ))}
              </span>
            )}
          </span>
        )}
        <Link href="/settings/notifications" className="text-button">התראות</Link>
        <Link href="/privacy" className="text-button">פרטיות</Link>
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/login" });
          }}
        >
          <button className="text-button" type="submit">התנתקות</button>
        </form>
      </div>
    </main>
  );
}
