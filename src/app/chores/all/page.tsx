import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { doneTodayIds, groupChores, loadChores, rowOf } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { withFrom } from "@/lib/nav";
import { AllList } from "./all-list";

export default async function AllChoresPage() {
  await connection();
  const { chores, now } = await loadChores(getDb());
  const doneIds = await doneTodayIds(getDb(), now);
  const groups = groupChores(chores, now).map((g) => ({ title: g.title, rows: g.chores.map((c) => rowOf(c, now)) }));

  return (
    <main>
      <BackLink href="/chores" />
      <header className="room-header" data-paint="rose">
        <h1>כל המטלות</h1>
      </header>
      <div className="chore-add">
        <Link href={withFrom("/chores/new", "/chores/all")} className="button">+ מטלה חדשה</Link>
      </div>
      {groups.length === 0 ? (
        <div className="empty">
          <strong>אין מטלות</strong>
          לחצו על ״+ מטלה חדשה״ כדי להתחיל.
        </div>
      ) : (
        <AllList groups={groups} doneIds={doneIds} />
      )}
    </main>
  );
}
