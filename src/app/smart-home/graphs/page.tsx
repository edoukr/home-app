import Link from "next/link";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { FAILURE_TEXT } from "@/lib/smart-home";
import { todayIso } from "@/lib/expenses";
import { HISTORY_FAILURE_TEXT, loadHistory, parseSpan, PRESET_LABELS, PRESETS } from "@/lib/smart-home-history";
import { Graphs } from "./graphs";
import { RangePicker } from "./range-picker";

export const metadata = { title: "גרפים" };

/** Readings, lights and ACs over time, from Home Assistant's own recorder: a preset, or any days. */
export default async function GraphsPage(props: PageProps<"/smart-home/graphs">) {
  await connection();
  const params = await props.searchParams;
  const from = safeFrom(params.from);
  const now = new Date();
  const span = parseSpan(params, now);
  const result = await loadHistory({ span, now });
  const failure = result.ok ? null : result.reason === "history" ? HISTORY_FAILURE_TEXT : FAILURE_TEXT[result.reason];
  const keep = from ? `&from=${encodeURIComponent(from)}` : "";

  return (
    <main>
      <BackLink href="/smart-home" from={from} />
      <header className="room-header" data-paint="lilac">
        <h1>גרפים</h1>
      </header>
      <nav className="seg" aria-label="טווח">
        {PRESETS.map((r) => (
          <Link key={r} href={`/smart-home/graphs?range=${r}${keep}`} aria-current={r === span.preset ? "page" : undefined} replace>
            {PRESET_LABELS[r]}
          </Link>
        ))}
      </nav>
      <RangePicker key={`${span.from}-${span.to}`} start={span.from} end={span.to} today={todayIso(now)} from={from} />
      {failure ? (
        <div className="empty" data-testid="graphs-off">
          <strong>{failure.title}</strong>
          {failure.hint}
        </div>
      ) : (
        result.ok && <Graphs key={`${span.preset}-${span.from}-${span.to}`} view={result.view} />
      )}
    </main>
  );
}
