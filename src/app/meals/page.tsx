import Link from "next/link";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { KitchenTabs } from "@/app/kitchen-tabs";
import { getDb } from "@/lib/db";
import { loadMealList, type MealRow } from "@/lib/meals";
import { withFrom } from "@/lib/nav";

function Row({ meal }: { meal: MealRow }) {
  return (
    <li>
      <Link href={withFrom(`/meals/${meal.id}`, "/meals")} className="meal-row">
        <span className="meal-info">
          <span className="meal-name">{meal.name}</span>
          <span className="meal-sub">{meal.cost ? `${meal.line} · ${meal.cost}` : meal.line}</span>
        </span>
        <span className="meal-chip" data-ready={meal.ready}>{meal.chip}</span>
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
      <header className="room-header" data-paint="sage">
        <h1>מטבח</h1>
        <p>מזווה</p>
      </header>
      <KitchenTabs current="meals" />

      <div className="section-head">
        <h2 className="section-title">בקרוב</h2>
        <Link href={withFrom("/meals/new", "/meals")} className="text-button">+ ארוחה ←</Link>
      </div>
      {upcoming.length === 0 ? (
        <div className="empty">
          <strong>אין ארוחות מתוכננות</strong>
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
