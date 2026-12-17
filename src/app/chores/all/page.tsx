import { connection } from "next/server";
import { doneToday, groupChores, loadChores, rowOf } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { withFrom } from "@/lib/nav";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { BottomAction } from "@/app/bottom-action";
import { SavedNotice } from "../saved-notice";
import { loadSaved } from "../saved";
import { AllList } from "./all-list";
import { OrderDayRow } from "../order-day-row";

export default async function AllChoresPage(props: PageProps<"/chores/all">) {
  await connection();
  const { chores, now } = await loadChores(getDb());
  const done = await doneToday(getDb(), now);
  const groups = groupChores(chores, now).map((g) => ({ title: g.title, rows: g.chores.map((c) => rowOf(c, now)) }));

  const saved = await loadSaved(getDb(), (await props.searchParams).saved);

  return (
    <main>
      <RoomBand room="service" paint="rose" title="שירות" extra={<OrderDayRow />} />
      <RoomTabs room="service" current="all" />
      <BottomAction href={withFrom("/chores/new", "/chores/all")}>+ מטלה</BottomAction>
      {groups.length === 0 ? (
        <div className="empty">
          <strong>אין מטלות</strong>
        </div>
      ) : (
        <AllList key={groups.flatMap((g) => g.rows.map((r) => r.id)).sort().join(",")} groups={groups} done={done} />
      )}
      <SavedNotice saved={saved} />
    </main>
  );
}
