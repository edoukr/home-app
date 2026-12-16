import { connection } from "next/server";
import { deletedChoreName, doneToday, groupChores, loadChores, rowOf } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { withFrom } from "@/lib/nav";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { BottomAction } from "@/app/bottom-action";
import { AllList } from "./all-list";
import { DeletedChoreToast } from "../deleted-toast";
import { OrderDayRow } from "../order-day-row";

export default async function AllChoresPage({ searchParams }: PageProps<"/chores/all">) {
  await connection();
  const raw = (await searchParams).deleted;
  const deletedId = Array.isArray(raw) ? raw[0] : raw;
  const deletedName = deletedId ? await deletedChoreName(getDb(), deletedId) : undefined;
  const { chores, now } = await loadChores(getDb());
  const done = await doneToday(getDb(), now);
  const groups = groupChores(chores, now).map((g) => ({ title: g.title, rows: g.chores.map((c) => rowOf(c, now)) }));

  return (
    <main>
      {deletedId && deletedName && <DeletedChoreToast key={deletedId} id={deletedId} name={deletedName} />}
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
