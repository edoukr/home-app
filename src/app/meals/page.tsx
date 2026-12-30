import Link from "next/link";
import { connection } from "next/server";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { BottomAction } from "@/app/bottom-action";
import { getDb } from "@/lib/db";
import { loadMealList, UNDO_SECONDS, type MealRow } from "@/lib/meals";
import { DeletedMealToast } from "./undo-toast";
import { withFrom } from "@/lib/nav";

export const metadata = { title: "מטבח · ארוחות" };

function Row({ meal }: { meal: MealRow }) {
  return (
    <li>
      <Link href={withFrom(`/meals/${meal.id}`, "/meals")} prefetch={false} className="meal-row">
        <span className="meal-info">
          <span className="meal-name">{meal.name}</span>
          <span className="meal-sub">
            {meal.cost ? `${meal.line} · ${meal.cost}` : meal.line}
            {meal.chip ? <> · <span className="meal-status" data-ready={meal.ready} data-testid="meal-status">{meal.chip}</span></> : null}
          </span>
        </span>
        <span aria-hidden="true">←</span>
      </Link>
    </li>
  );
}

export default async function MealsPage(props: PageProps<"/meals">) {
  await connection();
  const query = await props.searchParams;
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
  const [undo, gone] = [one(query.undo), one(query.gone)];
  const { upcoming, past } = await loadMealList(getDb());
  return (
    <main>
      <RoomBand room="kitchen" paint="sage" title="מטבח" />
      <RoomTabs room="kitchen" current="meals" />
      <BottomAction href={withFrom("/meals/new", "/meals")}>+ ארוחה</BottomAction>
      {undo && gone && <DeletedMealToast key={undo} undoId={undo} text={gone.slice(0, 80)} seconds={UNDO_SECONDS} />}
      <h2 className="section-title">הקרובות</h2>
      {upcoming.length === 0 ? (
        <div className="empty">
          <strong>עוד לא תכננתם ארוחה</strong>
        </div>
      ) : (
        <ul className="inv-list" data-testid="meals-upcoming">
          {upcoming.map((m) => <Row key={m.id} meal={m} />)}
        </ul>
      )}

      {past.length > 0 && (
        <>
          <h2 className="section-title">היו</h2>
          <ul className="inv-list" data-testid="meals-past">
            {past.map((m) => <Row key={m.id} meal={m} />)}
          </ul>
        </>
      )}
    </main>
  );
}
