import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { rowOf } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { loadToday } from "@/lib/meal-tasks";
import { loadOrder } from "@/lib/order-day";
import { TodayView } from "./today-view";

export default async function ChoresTodayPage() {
  await connection();
  const data = await loadToday(getDb());
  const { today, now } = data;
  const order = today.cards.some((c) => c.chore.kind === "order") ? await loadOrder(getDb()) : undefined;

  return (
    <main>
      <BackLink href="/" />
      <header className="room-header" data-paint="rose">
        <h1>שירות</h1>
        <p data-testid="chores-date">{data.dateText}</p>
      </header>
      <TodayView
        cards={today.cards.map((c) => ({
          ...rowOf(c.chore, now),
          done: c.done,
          order: c.chore.kind === "order" ? order : undefined,
        }))}
        dots={data.dots}
        weekLine={data.weekLine}
        more={today.more}
        allClear={today.allClear}
        bonus={today.bonus && rowOf(today.bonus, now)}
      />
    </main>
  );
}
