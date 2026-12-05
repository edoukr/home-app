import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { loadManageView } from "@/lib/manage";
import { riseupConfigured } from "@/lib/riseup";
import { isAdmin } from "@/lib/admin";
import { loadFirstNames, loadPeople } from "@/lib/users";
import { ManageRow } from "./manage-row";
import { PersonForm } from "./person-form";

export default async function SettingsPage() {
  await connection();
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const db = getDb();
  const me = (await loadFirstNames(db, [email]))[email];
  const view = await loadManageView(db, me, riseupConfigured(process.env));
  const people = await loadPeople(db);
  return (
    <main>
      <BackLink href="/" />
      <header className="room-header" data-paint="sky">
        <h1>ניהול</h1>
      </header>

      {view.attention.length > 0 && (
        <section className="manage-need" aria-labelledby="need-title" data-testid="attention">
          <h2 id="need-title" className="section-title">צריך טיפול</h2>
          <ul className="manage-list">
            {view.attention.map((l) => <ManageRow key={l.key} line={l} />)}
          </ul>
        </section>
      )}

      <h2 className="section-title">חיבורים</h2>
      <ul className="manage-list" data-testid="connections">
        {view.connections.map((l) => <ManageRow key={l.key} line={l} testId={`conn-${l.key}`} />)}
        <li>
          <Link href="/settings/syncs" className="manage-row">
            <strong>היסטוריית עדכונים</strong>
            <span className="manage-go" aria-hidden="true">←</span>
          </Link>
        </li>
        <li>
          <Link href="/settings/audit" className="manage-row">
            <strong>פעולות</strong>
            <span className="manage-go" aria-hidden="true">←</span>
          </Link>
        </li>
        {isAdmin(email, process.env.ADMIN_EMAILS) && (
          <li>
            <Link href="/settings/monitoring" className="manage-row">
              <strong>ניטור</strong>
              <span className="manage-go" aria-hidden="true">←</span>
            </Link>
          </li>
        )}
      </ul>

      {isAdmin(email, process.env.ADMIN_EMAILS) && (
        <section aria-labelledby="people-title" data-testid="people">
          <h2 id="people-title" className="section-title">אנשים</h2>
          <ul className="manage-list">
            {people.map((p) => (
              <li key={p.email} className="manage-row">
                <PersonForm email={p.email} name={p.name} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="section-title">הגדרות הבית</h2>
      <ul className="manage-list" data-testid="home-settings">
        {view.home.map((l) => <ManageRow key={l.key} line={l} />)}
      </ul>

      <h2 className="section-title">מה האפליקציה למדה</h2>
      <ul className="manage-list">
        <ManageRow line={view.learned} />
      </ul>

      <p className="manage-version"><small dir="ltr">{view.version}</small></p>
    </main>
  );
}
