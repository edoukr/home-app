import { connection } from "next/server";
import { doneToday, groupWithDue, loadChores, rowOf } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { withFrom } from "@/lib/nav";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { BottomAction } from "@/app/bottom-action";
import { AllList } from "./all-list";
import { OrderDayRow } from "../order-day-row";

export default async function AllChoresPage() {
  await connection();
  const { chores, now, today } = await loadChores(getDb());
  const done = await doneToday(getDb(), now);
  const groups = groupWithDue(chores, new Set((today.dueRest ?? []).map((c) => c.id)), now).map((g) => ({ title: g.title, rows: g.chores.map((c) => rowOf(c, now)) }));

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
    </main>
  );
}
