import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { loadChores, rowOf } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { TodayView } from "./today-view";

export default async function ChoresTodayPage() {
  await connection();
  const data = await loadChores(getDb());
  const { today, now } = data;

  return (
    <main>
      <BackLink href="/" />
      <header className="room-header" data-paint="sage">
        <h1>היום</h1>
        <p data-testid="chores-date">{data.dateText}</p>
      </header>
      <TodayView
        cards={today.cards.map((c) => ({ ...rowOf(c.chore, now), done: c.done }))}
        dots={data.dots}
        weekLine={data.weekLine}
        more={today.more}
        allClear={today.allClear}
        bonus={today.bonus && rowOf(today.bonus, now)}
      />
    </main>
  );
}
