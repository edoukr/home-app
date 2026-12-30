import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { requireAdmin } from "@/app/settings/require-admin";
import { getDb } from "@/lib/db";
import { buildManageView, fetchManageData, peopleFrom } from "@/lib/manage";
import type { User } from "@/lib/users";
import { ManageRow } from "./manage-row";

export const metadata = { title: "ניהול" };

export default async function SettingsPage() {
  await connection();
  const email = await requireAdmin();
  const db = getDb();
  const [users, data] = await Promise.all([db.repo<User>("users").list(), fetchManageData(db)]);
  const { me } = peopleFrom(users, email);
  const view = buildManageView(data, me, new Date());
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

      <h2 className="section-title">הבית</h2>
      <ul className="manage-list" data-testid="home-settings">
        {view.home.map((l) => <ManageRow key={l.key} line={l} testId={`home-${l.key}`} />)}
      </ul>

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
      </div>
    </main>
  );
}
