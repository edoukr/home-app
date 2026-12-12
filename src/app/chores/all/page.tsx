import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { doneToday, groupChores, loadChores, rowOf } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { safeFrom, withFrom } from "@/lib/nav";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { BottomAction } from "@/app/bottom-action";
import { AllList } from "./all-list";

export default async function AllChoresPage(props: PageProps<"/chores/all">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const { chores, now } = await loadChores(getDb());
  const done = await doneToday(getDb(), now);
  const groups = groupChores(chores, now).map((g) => ({ title: g.title, rows: g.chores.map((c) => rowOf(c, now)) }));

  return (
    <main>
      <BackLink href="/chores" from={from} />
      <RoomBand room="service" paint="rose" title="שירות" />
      <RoomTabs room="service" current="all" />
      <BottomAction href={withFrom("/chores/new", "/chores/all")}>+ מטלה</BottomAction>
      {groups.length === 0 ? (
        <div className="empty">
          <strong>אין מטלות</strong>
          לחצו על ״+ מטלה חדשה״ כדי להתחיל.
        </div>
      ) : (
        <AllList groups={groups} done={done} />
      )}
    </main>
  );
}
