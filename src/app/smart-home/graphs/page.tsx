import Link from "next/link";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { FAILURE_TEXT } from "@/lib/smart-home";
import { HISTORY_FAILURE_TEXT, loadHistory, parseRange, RANGE_LABELS, RANGES } from "@/lib/smart-home-history";
import { Graphs } from "./graphs";

/** Temperatures, lights and ACs over time, from Home Assistant's own recorder. */
export default async function GraphsPage(props: PageProps<"/smart-home/graphs">) {
  await connection();
  const params = await props.searchParams;
  const from = safeFrom(params.from);
  const range = parseRange(params.range);
  const result = await loadHistory({ range });
  const failure = result.ok ? null : result.reason === "history" ? HISTORY_FAILURE_TEXT : FAILURE_TEXT[result.reason];
  const keep = from ? `&from=${encodeURIComponent(from)}` : "";

  return (
    <main>
      <BackLink href="/smart-home" from={from} />
      <header className="room-header" data-paint="lilac">
        <h1>גרפים</h1>
      </header>
      <nav className="seg" aria-label="טווח">
        {RANGES.map((r) => (
          <Link key={r} href={`/smart-home/graphs?range=${r}${keep}`} aria-current={r === range ? "page" : undefined} replace>
            {RANGE_LABELS[r]}
          </Link>
        ))}
      </nav>
      {failure ? (
        <div className="empty" data-testid="graphs-off">
          <strong>{failure.title}</strong>
          {failure.hint}
        </div>
      ) : (
        result.ok && <Graphs key={range} view={result.view} />
      )}
    </main>
  );
}
