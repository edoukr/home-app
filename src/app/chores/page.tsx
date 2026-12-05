import Link from "next/link";
import { connection } from "next/server";
import { clock, dayOf, idleText, loadDay, parseDay, rowOf } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { loadToday, openMealTasks } from "@/lib/meal-tasks";
import { loadOrder } from "@/lib/order-day";
import { FutureView, PastView } from "./day-parts";
import { TodayView } from "./today-view";
import { WeekStrip } from "./week-strip";

export default async function ChoresTodayPage(props: PageProps<"/chores">) {
  await connection();
  const db = getDb();
  const now = clock();
  const today = dayOf(now);
  const raw = (await props.searchParams).day;
  const day = parseDay(typeof raw === "string" ? raw : undefined, today);
  const data = await loadDay(db, day, now, day > today ? await openMealTasks(db) : []);
  const live = data.kind === "today" ? await loadToday(db, now) : undefined;
  const order = live?.today.cards.some((c) => c.chore.kind === "order") ? await loadOrder(db) : undefined;

  return (
    <main>
      <header className="room-header" data-paint="rose">
        <h1>שירות</h1>
      </header>
      <WeekStrip data={data} today={today} />
      <div className="day-head">
        <div>
          <h2 className="day-title" data-testid="day-title">{data.title}</h2>
          <p className="day-sub" data-testid="chores-date">{data.sub}</p>
        </div>
        {data.kind !== "today" && (
          <Link href="/chores" className="button day-today" data-testid="to-today">
            להיום
          </Link>
        )}
      </div>
      {live && (
        <TodayView
          cards={live.today.cards.map((c) => ({
            ...rowOf(c.chore, live.now),
            done: c.done,
            order: c.chore.kind === "order" ? order : undefined,
          }))}
          doneToday={data.logs}
          weekLine={live.weekLine}
          more={live.today.more}
          allClear={live.today.allClear}
          idleText={idleText(live.today)}
          empty={live.today.empty}
          bonus={live.today.bonus && rowOf(live.today.bonus, live.now)}
        />
      )}
      {data.kind === "past" && <PastView key={day} day={day} logs={data.logs} choices={data.choices} />}
      {data.kind === "future" && <FutureView expected={data.expected} shabbat={data.shabbat} />}
    </main>
  );
}
