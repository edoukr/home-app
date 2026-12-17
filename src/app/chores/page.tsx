import Link from "next/link";
import { connection } from "next/server";
import { clock, dayOf, idleText, missedText, parseDay, rowOf } from "@/lib/chores";
import { pauseText } from "@/lib/chore-pause";
import { getDb } from "@/lib/db";
import { loadServiceDay } from "@/lib/meal-tasks";
import { loadOrder } from "@/lib/order-day";
import { withFrom } from "@/lib/nav";
import { BottomAction } from "../bottom-action";
import { RoomTabs } from "../room-tabs";
import { RoomBand } from "../room-band";
import { OrderDayRow } from "./order-day-row";
import { FutureView, PastView } from "./day-parts";
import { SavedNotice } from "./saved-notice";
import { loadSaved } from "./saved";
import { TodayView } from "./today-view";
import { WeekStrip } from "./week-strip";

/** "היה ביום שני" first, then the rest of the small line. */
function missedSub(weekday: number, rest: string): string {
  return [missedText(weekday), rest].filter(Boolean).join(" · ");
}

export default async function ChoresTodayPage(props: PageProps<"/chores">) {
  await connection();
  const db = getDb();
  const now = clock();
  const today = dayOf(now);
  const raw = (await props.searchParams).day;
  const day = parseDay(typeof raw === "string" ? raw : undefined, today);
  const saved = await loadSaved(db, (await props.searchParams).saved);
  const { data, live, pause } = await loadServiceDay(db, day, now);
  const order = live?.today.cards.some((c) => c.chore.kind === "order") ? await loadOrder(db) : undefined;

  return (
    <main>
      <RoomBand room="service" paint="rose" title="שירות" extra={<OrderDayRow />} />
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
          <Link href="/chores/pause" prefetch={false} className="text-button">
            שינוי
          </Link>
        </p>
      )}
      {live && (
        <TodayView
          cards={live.today.cards.map((c) => ({
            ...rowOf(c.chore, live.now),
            sub: c.missed === undefined ? rowOf(c.chore, live.now).sub : missedSub(c.missed, c.chore.kind !== "order" ? rowOf(c.chore, live.now).sub : ""),
            missed: c.missed !== undefined,
            done: c.done,
            order: c.chore.kind === "order" ? order : undefined,
            skippable: c.chore.kind !== "meal" && c.chore.kind !== "order",
          }))}
          doneToday={data.logs}
          more={live.today.more}
          allClear={live.today.allClear}
          idleText={idleText(live.today)}
          bonus={live.today.bonus && rowOf(live.today.bonus, live.now)}
        />
      )}
      {live && !pause && (
        <div className="chore-more">
          <Link href="/chores/pause" prefetch={false} className="text-button" data-testid="pause-link">
            נוסעים? הפסקה במטלות ←
          </Link>
        </div>
      )}
      {live?.today.empty && <BottomAction href={withFrom("/chores/new", "/chores")}>+ מטלה</BottomAction>}
      {data.kind === "past" &&<PastView key={day} day={day} logs={data.logs} choices={data.choices} />}
      {data.kind === "future" && <FutureView expected={data.expected} shabbat={data.shabbat} />}
      <SavedNotice saved={saved} />
    </main>
  );
}
