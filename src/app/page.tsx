import { auth, signOut } from "@/auth";
import { withFrom } from "@/lib/nav";
import Link from "next/link";
import { getDb } from "@/lib/db";
import { loadHomeInfo } from "@/lib/home-info";
import { isAdmin, loadAdminBadge } from "@/lib/admin";
import { loadReconnectLine } from "@/lib/gmail-accounts";
import { FloorPlan } from "./floor-plan";

export default async function Home() {
  const session = await auth();
  const info = await loadHomeInfo(getDb());
  const reconnect = await loadReconnectLine(getDb(), session?.user?.email);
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
      <p className="lede">לאיזה חדר נכנסים?</p>
      <FloorPlan info={info.rooms} />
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
