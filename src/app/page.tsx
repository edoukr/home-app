import { auth, signOut } from "@/auth";
import { withFrom } from "@/lib/nav";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { loadHomeInfo } from "@/lib/home-info";
import { homeChore } from "@/lib/chores";
import { isAdmin, loadAdminBadge } from "@/lib/admin";
import { HOME_MESSAGES, loadConnectLine, loadReconnectLine } from "@/lib/gmail-accounts";
import { dismissConnectLineAction } from "./gmail-prompt-actions";
import { doneFormAction } from "./chores/actions";
import { FloorPlan } from "./floor-plan";

type Props = { searchParams: Promise<{ gmail?: string }> };

export default async function Home({ searchParams }: Props) {
  const session = await auth();
  const info = await loadHomeInfo(getDb());
  const chore = await homeChore(getDb());
  const reconnect = await loadReconnectLine(getDb(), session?.user?.email);
  const connect = reconnect ? undefined : await loadConnectLine(getDb(), session?.user?.email);
  const message = HOME_MESSAGES[(await searchParams).gmail ?? ""];
  const admin = isAdmin(session?.user?.email, process.env.ADMIN_EMAILS);
  const badge = admin ? await loadAdminBadge(getDb()) : "";
  const name = session?.user?.name?.split(" ")[0];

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
      {message && <p className="copy-status" role="status">{message}</p>}
      <p className="lede">לאיזה חדר נכנסים?</p>
      <FloorPlan info={info.rooms} />
      <div className="chore-home" data-testid="chore-home">
        <Link href="/chores" className="chore-home-link">
          <small>מטלות</small>
          <strong>{chore ? chore.name : "הכול נקי להיום"}</strong>
          <span className="chore-home-go" aria-hidden="true">←</span>
        </Link>
        {chore && (
          <form action={doneFormAction}>
            <input type="hidden" name="id" value={chore.id} />
            <button type="submit" className="chore-done chore-done-small" aria-label={`סימון כבוצע: ${chore.name}`} />
          </form>
        )}
      </div>
      <div className="home-actions">
        <Link href={withFrom("/expenses/new", "/")} className="button">+ הוספת הוצאה</Link>
        <Link href={withFrom("/inventory/shopping", "/")} className="button button-quiet">רשימת קניות</Link>
      </div>
      {info.lastExpense && <p className="home-last" data-testid="last-expense">{info.lastExpense}</p>}
      <div className="home-footer">
        {admin && (
          <span>
            <Link href="/settings" className="text-button">ניהול</Link>
            {badge && <span className="admin-badge" data-testid="admin-badge">{badge}</span>}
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
