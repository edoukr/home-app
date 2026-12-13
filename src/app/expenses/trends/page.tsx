import { connection } from "next/server";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { getDb } from "@/lib/db";
import { monthOf, parseMonth } from "@/lib/expense-month";
import { listRangeExpenses, lookbackStart, parsePeriod, toTrendExpenses } from "@/lib/expense-trends";
import { todayIso } from "@/lib/expenses";
import { TrendsView } from "./trends-view";

const first = <T,>(v: T | T[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function TrendsPage(props: PageProps<"/expenses/trends">) {
  await connection();
  const params = await props.searchParams;
  const today = todayIso(new Date());
  const thisMonth = monthOf(today);

  // One query for every period; the screen switches between them in the browser.
  const expenses = toTrendExpenses(await listRangeExpenses(getDb(), lookbackStart(thisMonth), thisMonth));

  return (
    <main className="month-screen">
      <RoomBand room="office" paint="ochre" title="משרד" />
      <RoomTabs room="office" current="trends" />
      <TrendsView
        expenses={expenses}
        today={today}
        initialPeriod={parsePeriod(first(params.period))}
        initialSelected={parseMonth(first(params.sel))}
      />
    </main>
  );
}
