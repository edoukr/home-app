import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { signOut } from "@/auth";
import { connection } from "next/server";
import { requireAdmin } from "@/app/settings/require-admin";
import { getDb } from "@/lib/db";
import { loadManageView } from "@/lib/manage";
import { riseupConfigured } from "@/lib/riseup";
import { loadFirstNames, loadPeople } from "@/lib/users";
import { loadHiddenActions } from "@/lib/home-actions";
import { ManageRow } from "./manage-row";
import { HomeActionsForm } from "./home-actions-form";
import { personRows } from "@/lib/people";
import { PersonForm } from "./person-form";

export default async function SettingsPage() {
  await connection();
  const email = await requireAdmin();
  const db = getDb();
  const me = (await loadFirstNames(db, [email]))[email];
  const view = await loadManageView(db, me, riseupConfigured(process.env), new Date(), email);
  const [people, hidden] = await Promise.all([loadPeople(db), loadHiddenActions(db, email)]);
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
      </ul>

      <section aria-labelledby="people-title" data-testid="people">
        <h2 id="people-title" className="section-title">אנשים</h2>
        <ul className="manage-list">
          {personRows(people, email).map((p) => (
            <li key={p.email} className="manage-row">
              <PersonForm email={p.email} name={p.name} label={p.label} />
            </li>
          ))}
        </ul>
      </section>

      <h2 className="section-title">הבית</h2>
      <ul className="manage-list" data-testid="home-settings">
        {view.home.map((l) => <ManageRow key={l.key} line={l} testId={`home-${l.key}`} />)}
      </ul>

      <section aria-labelledby="mine-title" data-testid="mine">
        <h2 id="mine-title" className="section-title">שלי</h2>
        <p className="manage-hint">הכפתורים שמופיעים אצלך במסך הבית:</p>
        <HomeActionsForm hidden={hidden} />
        <ul className="manage-list">
          <ManageRow line={{ key: "notifications", title: "התראות", text: "מה מגיע לטלפון שלך", href: "/settings/notifications", failed: false }} testId="mine-notifications" />
        </ul>
      </section>

      <h2 className="section-title">האפליקציה</h2>
      <ul className="manage-list">
        <ManageRow line={{ key: "decisions", title: "החלטות", text: "הצעות לשינוי באפליקציה, לבחירה", href: "/settings/decisions", failed: false }} testId="app-decisions" />
      </ul>

      <h2 className="section-title">יומנים</h2>
      <ul className="manage-list" data-testid="logs">
        {view.logs.map((l) => <ManageRow key={l.key} line={l} />)}
      </ul>

      <div className="manage-version manage-foot">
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
