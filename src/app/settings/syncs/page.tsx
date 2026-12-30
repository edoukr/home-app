import { requireAdmin } from "@/app/settings/require-admin";
import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadHistoryView } from "@/lib/sync-history";
import { SOURCE_NAMES, SOURCES, type Source } from "@/lib/sync-log";

export const metadata = { title: "היסטוריית עדכונים" };

type Props = { searchParams: Promise<{ source?: string; person?: string }> };

export default async function SyncsPage({ searchParams }: Props) {
  await connection();
  await requireAdmin();
  const view = await loadHistoryView(getDb(), await searchParams);
  const href = (source: string, person: string) => {
    const q = new URLSearchParams();
    if (source) q.set("source", source);
    if (person) q.set("person", person);
    const s = q.toString();
    return s ? `/settings/syncs?${s}` : "/settings/syncs";
  };
  const sourceChip = (s: Source) => (
    <Link replace key={s} href={href(view.filter === s ? "" : s, view.person)} aria-current={view.filter === s ? "page" : undefined}>
      {SOURCE_NAMES[s]}
    </Link>
  );
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>היסטוריית עדכונים</h1>
      </header>

      {view.connections.length > 0 && (
        <ul className="manage-list" data-testid="connections">
          {view.connections.map((c) => (
            <li key={c.key} data-failed={c.failed} data-testid={`card-${c.source}-${c.account || "none"}`}>
              <div className="manage-row">
                <strong>{c.title}</strong>
                <span>{c.text}</span>
              </div>
            </li>
          ))}
        </ul>
      )}

      <nav className="seg" aria-label="סינון" data-testid="filters">
        <Link replace href="/settings/syncs" aria-current={view.filter === "" && view.person === "" ? "page" : undefined}>הכול</Link>
        {SOURCES.map(sourceChip)}
      </nav>
      {view.people.length > 0 && (
        <nav className="seg" aria-label="סינון לפי אדם" data-testid="people-filters">
          {view.people.map((p) => (
            <Link replace key={p} href={href(view.filter, view.person === p ? "" : p)} aria-current={view.person === p ? "page" : undefined}>
              {p}
            </Link>
          ))}
        </nav>
      )}

      {view.days.length === 0 ? (
        <div className="empty">
          <strong>עוד אין עדכונים</strong>
          העדכונים יופיעו כאן אחרי העדכון הבא.
        </div>
      ) : (
        <div data-testid="sync-list">
          {view.days.map((day) => (
            <section key={day.key} className="sync-day">
              <h2 className="sync-day-title">{day.label}</h2>
              <ul className="sync-list">
                {day.rows.map((r) => {
                  if (r.kind === "quiet") {
                    return (
                      <li key={r.id} className="sync-row" data-kind="quiet">
                        <strong>{r.title}</strong> <span>{r.text}</span>
                      </li>
                    );
                  }
                  if (r.kind === "failure") {
                    return (
                      <li key={r.id} className="sync-row error" data-kind="failed">
                        <strong>{r.title}</strong> <span>{r.text}</span>
                        {r.hint && (
                          <small className="sync-hint">
                            {r.hint}
                            {r.href && <> <Link href={r.href}>{r.linkText} ←</Link></>}
                          </small>
                        )}
                      </li>
                    );
                  }
                  const head = (
                    <>
                      <span dir="ltr">{r.time}</span> <strong>{r.title}</strong> <span>{r.text}</span>
                      {r.manual && <small>ידני</small>}
                      {r.note && <small>{r.note}</small>}
                    </>
                  );
                  const inbox = r.inboxHref && <Link className="sync-inbox" href={r.inboxHref}>לאישור ←</Link>;
                  return (
                    <li key={r.id} className="sync-row" data-kind="run">
                      {r.details.length === 0 ? (
                        head
                      ) : (
                        <details className="sync-details" data-testid="run-details">
                          <summary>{head}</summary>
                          <ul>
                            {r.details.map((d) => (
                              <li key={d.key}>
                                {/* React escapes all text here: names and subjects come from the bank and from email. */}
                                <strong>{d.title}</strong>
                                <small>{d.meta}</small>
                                {d.notes.map((n) => <small key={n}>{n}</small>)}
                                {d.href && <Link href={d.href}>{d.linkText} ←</Link>}
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                      {inbox}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
