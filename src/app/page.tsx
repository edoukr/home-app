import { auth, signOut } from "@/auth";
import { withFrom } from "@/lib/nav";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { loadFirstNames, loadMyName, touchLastSeen } from "@/lib/users";
import { loadHomeInfo } from "@/lib/home-info";
import { isAdmin, loadAdminBadge } from "@/lib/admin";
import { countPending, pendingText } from "@/lib/bank-inbox";
import { riseupConfigured } from "@/lib/riseup";
import { HOME_MESSAGES, loadConnectLine, loadReconnectLine } from "@/lib/gmail-accounts";
import { dismissConnectLineAction } from "./gmail-prompt-actions";
import { FloorPlan } from "./floor-plan";
import { OneTimeNote } from "./one-time-note";

type Props = { searchParams: Promise<{ gmail?: string }> };

export default async function Home({ searchParams }: Props) {
  const session = await auth();
  await touchLastSeen(getDb(), session?.user?.email);
  const info = await loadHomeInfo(getDb());
  const reconnect = await loadReconnectLine(getDb(), session?.user?.email);
  const connect = reconnect ? undefined : await loadConnectLine(getDb(), session?.user?.email);
  const message = HOME_MESSAGES[(await searchParams).gmail ?? ""];
  const admin = isAdmin(session?.user?.email, process.env.ADMIN_EMAILS);
  const email = session?.user?.email;
  const me = admin && email ? (await loadFirstNames(getDb(), [email]))[email] : "";
  const badge = admin ? await loadAdminBadge(getDb(), me) : [];
  const pending = admin && riseupConfigured() ? await countPending(getDb()) : 0;
  const name = email ? await loadMyName(getDb(), email, session?.user?.name) : undefined;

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
      <FloorPlan info={info.rooms} />
      {pending > 0 && (
        <Link href="/expenses/inbox" className="inbox-strip" data-testid="home-inbox-strip">
          <span>{pendingText(pending)}</span>
          <span aria-hidden="true">←</span>
        </Link>
      )}
      <div className="home-actions">
        <Link href={withFrom("/expenses/new", "/")} className="button">+ הוספת הוצאה</Link>
        <Link href={withFrom("/inventory/shopping", "/")} className="button button-quiet">רשימת קניות</Link>
      </div>
      {info.lastExpense && <p className="home-last" data-testid="last-expense">{info.lastExpense}</p>}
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
