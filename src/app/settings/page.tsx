import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/app/settings/require-admin";
import { getDb } from "@/lib/db";
import { loadManageView } from "@/lib/manage";
import { riseupConfigured } from "@/lib/riseup";
import { loadFirstNames, loadPeople } from "@/lib/users";
import { ManageRow } from "./manage-row";
import { PersonForm } from "./person-form";

export default async function SettingsPage() {
  await connection();
  const email = await requireAdmin();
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
      </ul>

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

      <h2 className="section-title">הבית</h2>
      <ul className="manage-list" data-testid="home-settings">
        {view.home.map((l) => <ManageRow key={l.key} line={l} testId={`home-${l.key}`} />)}
      </ul>

      <h2 className="section-title">יומנים</h2>
      <ul className="manage-list" data-testid="logs">
        {view.logs.map((l) => <ManageRow key={l.key} line={l} />)}
      </ul>

      <p className="manage-version"><Link href="/privacy" className="text-button">פרטיות</Link></p>
    </main>
  );
}
