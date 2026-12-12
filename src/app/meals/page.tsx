import Link from "next/link";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { BottomAction } from "@/app/bottom-action";
import { getDb } from "@/lib/db";
import { loadMealList, type MealRow } from "@/lib/meals";
import { withFrom } from "@/lib/nav";

function Row({ meal }: { meal: MealRow }) {
  return (
    <li>
      <Link href={withFrom(`/meals/${meal.id}`, "/meals")} prefetch={false} className="meal-row">
        <span className="meal-info">
          <span className="meal-name">{meal.name}</span>
          <span className="meal-sub">{meal.cost ? `${meal.line} · ${meal.cost}` : meal.line}</span>
        </span>
        {meal.chip ? <span className="meal-chip" data-ready={meal.ready}>{meal.chip}</span> : null}
        <span aria-hidden="true">←</span>
      </Link>
    </li>
  );
}

export default async function MealsPage() {
  await connection();
  const { upcoming, past } = await loadMealList(getDb());
  return (
    <main>
      <BackLink href="/" />
      <RoomBand room="kitchen" paint="sage" title="מטבח" />
      <RoomTabs room="kitchen" current="meals" />
      <BottomAction href={withFrom("/meals/new", "/meals")}>+ ארוחה</BottomAction>
      <h2 className="section-title">הקרובות</h2>
      {upcoming.length === 0 ? (
        <div className="empty">
          <strong>עוד לא תכננתם ארוחה</strong>
          לחצו על ״+ ארוחה״ כדי להתחיל.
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
