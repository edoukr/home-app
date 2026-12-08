import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { doneTodayBy, groupChores, loadChores, rowOf } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { safeFrom, withFrom } from "@/lib/nav";
import { RoomTabs } from "@/app/room-tabs";
import { AllList } from "./all-list";

export default async function AllChoresPage(props: PageProps<"/chores/all">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const { chores, now } = await loadChores(getDb());
  const doneBy = await doneTodayBy(getDb(), now);
  const groups = groupChores(chores, now).map((g) => ({ title: g.title, rows: g.chores.map((c) => rowOf(c, now)) }));

  return (
    <main>
      <BackLink href="/chores" from={from} />
      <header className="room-header" data-paint="rose">
        <h1>שירות</h1>
      </header>
      <RoomTabs room="service" current="all" />
      <div className="chore-add">
        <Link href={withFrom("/chores/new", "/chores/all")} className="button">+ מטלה חדשה</Link>
      </div>
      {groups.length === 0 ? (
        <div className="empty">
          <strong>אין מטלות</strong>
          לחצו על ״+ מטלה חדשה״ כדי להתחיל.
        </div>
      ) : (
        <AllList groups={groups} doneBy={doneBy} />
      )}
    </main>
  );
}
