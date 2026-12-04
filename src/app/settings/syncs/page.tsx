import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { SOURCE_NAMES, SOURCES, loadSyncsView } from "@/lib/sync-log";

type Props = { searchParams: Promise<{ source?: string; person?: string; page?: string }> };

export default async function SyncsPage({ searchParams }: Props) {
  await connection();
  const view = await loadSyncsView(getDb(), await searchParams);
  const href = (source: string, person: string, page: number) => {
    const q = new URLSearchParams();
    if (source) q.set("source", source);
    if (person) q.set("person", person);
    if (page > 1) q.set("page", String(page));
    const s = q.toString();
    return s ? `/settings/syncs?${s}` : "/settings/syncs";
  };
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>סנכרונים</h1>
        <p>ריצות אחרונות של ריסאפ ומייל</p>
      </header>

      <div className="sync-cards" data-testid="sync-cards">
        {view.cards.map((c) => (
          <section key={c.title} className="sync-card" data-failed={c.failed} data-testid={`card-${c.source}-${c.account || "none"}`}>
            <h2>{c.title}</h2>
            <p><strong>{c.result}</strong>{c.last && ` · ${c.last}`}</p>
            <p>{c.today}</p>
            <p>{c.lastOk ? `הצלחה אחרונה: ${c.lastOk}` : "עוד אין הצלחה"}</p>
          </section>
        ))}
      </div>

      <nav className="sync-chips" aria-label="סינון לפי מקור">
        <Link href={href("", view.person, 1)} className="button button-quiet" aria-current={view.filter === "" ? "page" : undefined}>הכול</Link>
        {SOURCES.map((s) => (
          <Link key={s} href={href(s, view.person, 1)} className="button button-quiet" aria-current={view.filter === s ? "page" : undefined}>
            {SOURCE_NAMES[s]}
          </Link>
        ))}
      </nav>
      <nav className="sync-chips" aria-label="סינון לפי אדם" data-testid="person-chips">
        <Link href={href(view.filter, "", 1)} className="button button-quiet" aria-current={view.person === "" ? "page" : undefined}>כולם</Link>
        {view.people.map((p) => (
          <Link key={p} href={href(view.filter, p, 1)} className="button button-quiet" aria-current={view.person === p ? "page" : undefined}>
            {p}
          </Link>
        ))}
      </nav>

      {view.rows.length === 0 ? (
        <div className="empty">
          <strong>אין ריצות</strong>
          ריצות יופיעו כאן אחרי הסנכרון הבא.
        </div>
      ) : (
        <ul className="sync-list" data-testid="sync-list">
          {view.rows.map((r) =>
            r.kind === "quiet" ? (
              <li key={r.id} className="sync-row" data-kind="quiet">
                <span dir="ltr">{r.time}</span> <span>{r.source}</span> <span>{r.text}</span>
              </li>
            ) : (
              <li key={r.id} className={r.failed ? "sync-row error" : "sync-row"} data-kind={r.failed ? "failed" : "run"}>
                <span dir="ltr">{r.time}</span> <span>{r.source}</span> <strong>{r.result}</strong>
                {r.counts && <span>{r.counts}</span>}
                {r.manual && <small>ידני</small>}
                {r.note && <small>{r.note}</small>}
                {r.details.length > 0 && (
                  <details className="sync-details" data-testid="run-details">
                    <summary>מה נמצא ({r.details.length})</summary>
                    <ul>
                      {r.details.map((d) => (
                        <li key={d.key}>
                          {/* React escapes all text here: names and subjects come from the bank and from email. */}
                          <strong>{d.title}</strong>
                          <small>{d.meta}</small>
                          {d.notes.map((n) => <small key={n}>{n}</small>)}
                          {d.href && <Link href={d.href}>{d.linkText}</Link>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            ),
          )}
        </ul>
      )}

      <p className="sync-pager">
        {view.page > 1 && <Link href={href(view.filter, view.person, view.page - 1)} className="button button-quiet">הקודם</Link>}
        {view.hasNext && <Link href={href(view.filter, view.person, view.page + 1)} className="button button-quiet">הבא</Link>}
      </p>
    </main>
  );
}
