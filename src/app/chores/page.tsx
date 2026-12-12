import Link from "next/link";
import { connection } from "next/server";
import { clock, dayOf, idleText, parseDay, rowOf } from "@/lib/chores";
import { pauseText } from "@/lib/chore-pause";
import { getDb } from "@/lib/db";
import { loadServiceDay } from "@/lib/meal-tasks";
import { loadOrder } from "@/lib/order-day";
import { loadServiceExtras } from "@/lib/repairs";
import { RoomTabs } from "../room-tabs";
import { ServiceExtrasView } from "./service-extras";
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
  const { data, live, pause } = await loadServiceDay(db, day, now);
  const extras = data.kind === "today" ? await loadServiceExtras(db) : undefined;
  const order =live?.today.cards.some((c) => c.chore.kind === "order") ? await loadOrder(db) : undefined;

  return (
    <main>
      <header className="room-header" data-paint="rose">
        <h1>שירות</h1>
      </header>
      <RoomTabs room="service" current="today" />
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
      {pause && (
        <p className="pause-banner" data-testid="pause-banner">
          <span>{pauseText(pause, today)}</span>
          <Link href="/chores/pause" className="text-button">
            שינוי
          </Link>
        </p>
      )}
      {live && (
        <TodayView
          cards={live.today.cards.map((c) => ({
            ...rowOf(c.chore, live.now),
            done: c.done,
            order: c.chore.kind === "order" ? order : undefined,
            skippable: c.chore.kind !== "meal" && c.chore.kind !== "order",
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
      {live && !pause && (
        <div className="chore-more">
          <Link href="/chores/pause" className="text-button" data-testid="pause-link">
            נוסעים? הפסקה במטלות ←
          </Link>
        </div>
      )}
      {extras && <ServiceExtrasView extras={extras} />}
      {data.kind === "past" &&<PastView key={day} day={day} logs={data.logs} choices={data.choices} />}
      {data.kind === "future" && <FutureView expected={data.expected} shabbat={data.shabbat} />}
    </main>
  );
}
