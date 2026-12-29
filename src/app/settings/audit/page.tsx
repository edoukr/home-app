import { requireAdmin } from "@/app/settings/require-admin";
import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { loadAllExpenses } from "@/lib/audit-expenses";
import { loadAllItems, STATUS_NAMES, STATUSES } from "@/lib/audit-items";
import { loadAllProjects, STATUS_NAMES as PROJECT_STATUS_NAMES, STATUSES as PROJECT_STATUSES } from "@/lib/audit-project-list";
import { emptyHistory, loadHistory, SECTIONS, SECTION_NAMES } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { withFrom } from "@/lib/nav";

type Query = { tab?: string; section?: string; person?: string; source?: string; category?: string; store?: string; stage?: string; status?: string; q?: string; cursor?: string };
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const text = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/** This page's own address with the current filters, so back from an expense returns here. */
function hereHref(query: Query, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...query, ...extra })) if (v) p.set(k, v);
  return `/settings/audit?${p.toString()}`;
}

async function History({ query }: { query: Query }) {
  const view = await loadHistory(getDb(), query, query.cursor ?? "");
  const empty = emptyHistory(view.filter);
  return (
    <>
      <form method="get" className="audit-filters" data-testid="history-filters">
        <input type="hidden" name="tab" value="history" />
        <select name="section" defaultValue={view.filter.section} aria-label="חלק באפליקציה">
          <option value="">כל החלקים</option>
          {SECTIONS.map((s) => <option key={s} value={s}>{SECTION_NAMES[s]}</option>)}
        </select>
        <select name="person" defaultValue={view.filter.person} aria-label="מי">
          <option value="">כולם</option>
          {view.people.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <input type="search" name="q" defaultValue={view.filter.q} placeholder="חיפוש" aria-label="חיפוש" />
        <button type="submit" className="button">סינון</button>
      </form>
      {view.days.length === 0 ? (
        <div className="empty" data-testid="history-empty">
          <strong>{empty.title}</strong>
          {empty.hint}
          {empty.filtered && (
            <>
              {" "}
              <Link replace href="/settings/audit?tab=history" className="text-button">ניקוי סינון</Link>
            </>
          )}
        </div>
      ) : (
        <div data-testid="audit-list">
          {view.days.map((day) => (
            <section key={day.key} className="sync-day">
              <h2 className="sync-day-title">{day.label}</h2>
              <ul className="sync-list">
                {day.rows.map((r) => (
                  <li key={r.id} className="sync-row" data-testid="audit-row">
                    <span dir="ltr">{r.time}</span> <strong>{r.who}</strong> <span>{r.what}</span> <span>{r.label}</span>
                    <small>{r.source}</small>
                    {r.changes.map((c) => <small key={c}>{c}</small>)}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {view.next && <Link replace href={hereHref(query, { cursor: view.next })} className="button">עוד</Link>}
        </div>
      )}
    </>
  );
}

async function AllExpenses({ query }: { query: Query }) {
  const view = await loadAllExpenses(getDb(), query);
  const back = hereHref(query);
  return (
    <>
      <form method="get" className="audit-filters" data-testid="all-filters">
        <input type="hidden" name="tab" value="all" />
        <input type="search" name="q" defaultValue={view.filter.q} placeholder="חיפוש: הערה, קטגוריה, סכום" aria-label="חיפוש" />
        <select name="person" defaultValue={view.filter.person} aria-label="מי שילם">
          <option value="">כולם</option>
          {view.people.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select name="source" defaultValue={view.filter.source} aria-label="מקור">
          <option value="">כל המקורות</option>
          {view.sources.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select name="category" defaultValue={view.filter.category} aria-label="קטגוריה">
          <option value="">כל הקטגוריות</option>
          {view.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="submit" className="button">סינון</button>
      </form>
      <p data-testid="all-total">
        <strong>{view.total}</strong> · {view.count === 1 ? "הוצאה אחת" : `${view.count} הוצאות`}
      </p>
      {view.rows.length === 0 ? (
        <div className="empty"><strong>אין הוצאות</strong>אין הוצאות שמתאימות לסינון.</div>
      ) : (
        <ul className="sync-list" data-testid="all-list">
          {view.rows.map((r) => (
            <li key={r.id}>
              <Link href={withFrom(`/expenses/${r.id}`, back)} className="sync-row" data-testid="all-row">
                <span>{r.date}</span> <strong>{r.title}</strong> <span>{r.amount}</span>
                <small>{r.category} · {r.who} · {r.source}</small>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

async function AllItems({ query }: { query: Query }) {
  const view = await loadAllItems(getDb(), query);
  const back = hereHref(query);
  return (
    <>
      <form method="get" className="audit-filters" data-testid="items-filters">
        <input type="hidden" name="tab" value="items" />
        <input type="search" name="q" defaultValue={view.filter.q} placeholder="חיפוש: שם, קטגוריה, חנות" aria-label="חיפוש" />
        <select name="category" defaultValue={view.filter.category} aria-label="קטגוריה">
          <option value="">כל הקטגוריות</option>
          {view.categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select name="store" defaultValue={view.filter.store} aria-label="חנות">
          <option value="">כל החנויות</option>
          {view.stores.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select name="status" defaultValue={view.filter.status} aria-label="מצב">
          <option value="">כולם</option>
          {STATUSES.map((s) => <option key={s} value={s}>{STATUS_NAMES[s]}</option>)}
        </select>
        <button type="submit" className="button">סינון</button>
      </form>
      <p data-testid="items-total">
        <strong>{view.count === 1 ? "מוצר אחד" : `${view.count} מוצרים`}</strong>
      </p>
      {view.rows.length === 0 ? (
        <div className="empty"><strong>אין מוצרים</strong>אין מוצרים שמתאימים לסינון.</div>
      ) : (
        <ul className="sync-list" data-testid="items-list">
          {view.rows.map((r) => {
            const body = (
              <>
                <strong>{r.name}</strong> <span>{r.quantity}</span>
                <small>{r.category} · {r.store}{r.removed ? " · הוסר" : ""}</small>
              </>
            );
            return (
              <li key={r.id}>
                {r.removed ? (
                  <div className="sync-row" data-testid="items-row">{body}</div>
                ) : (
                  <Link href={withFrom(`/inventory/${r.id}`, back)} className="sync-row" data-testid="items-row">{body}</Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

async function AllProjects({ query }: { query: Query }) {
  const view = await loadAllProjects(getDb(), query);
  const back = hereHref(query);
  return (
    <>
      <form method="get" className="audit-filters" data-testid="projects-filters">
        <input type="hidden" name="tab" value="projects" />
        <input type="search" name="q" defaultValue={view.filter.q} placeholder="חיפוש: שם פרויקט" aria-label="חיפוש" />
        <select name="stage" defaultValue={view.filter.stage} aria-label="שלב">
          <option value="">כל השלבים</option>
          {view.stages.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select name="status" defaultValue={view.filter.status} aria-label="מצב">
          <option value="">כולם</option>
          {PROJECT_STATUSES.map((s) => <option key={s} value={s}>{PROJECT_STATUS_NAMES[s]}</option>)}
        </select>
        <button type="submit" className="button">סינון</button>
      </form>
      {view.count > 0 && (
        <p data-testid="projects-total">
          <strong>{view.count === 1 ? "פרויקט אחד" : `${view.count} פרויקטים`}</strong>
        </p>
      )}
      {view.rows.length === 0 ? (
        <div className="empty">
          <strong>{view.filter.q || view.filter.stage || view.filter.status ? "אין פרויקטים שמתאימים לסינון" : "אין פרויקטים"}</strong>
        </div>
      ) : (
        <ul className="sync-list" data-testid="projects-list">
          {view.rows.map((r) => {
            const body = (
              <>
                <strong>{r.name}</strong> <span>{r.stage}</span>
                <small>{r.dates}{r.removed ? " · נמחק" : ""}</small>
              </>
            );
            return (
              <li key={r.id}>
                {r.removed ? (
                  <div className="sync-row" data-testid="projects-row">{body}</div>
                ) : (
                  <Link href={withFrom(`/projects/${r.id}`, back)} className="sync-row" data-testid="projects-row">{body}</Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default async function AuditPage({ searchParams }: Props) {
  await connection();
  await requireAdmin();
  const raw = await searchParams;
  const query: Query = {
    tab: text(raw.tab),
    section: text(raw.section),
    person: text(raw.person),
    source: text(raw.source),
    category: text(raw.category),
    store: text(raw.store),
    stage: text(raw.stage),
    status: text(raw.status),
    q: text(raw.q),
    cursor: text(raw.cursor),
  };
  const tab = query.tab === "all" || query.tab === "items" || query.tab === "projects" ? query.tab : "history";
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>פעולות</h1>
      </header>

      <nav className="seg seg-tight" aria-label="תצוגה">
        <Link replace href="/settings/audit?tab=history" aria-current={tab === "history" ? "page" : undefined}>היסטוריה</Link>
        <Link replace href="/settings/audit?tab=all" aria-current={tab === "all" ? "page" : undefined}>הוצאות</Link>
        <Link replace href="/settings/audit?tab=items" aria-current={tab === "items" ? "page" : undefined}>מוצרים</Link>
        <Link replace href="/settings/audit?tab=projects" aria-current={tab === "projects" ? "page" : undefined}>פרויקטים</Link>
      </nav>

      {tab === "history" ? (
        <History query={query} />
      ) : tab === "all" ? (
        <AllExpenses query={query} />
      ) : tab === "items" ? (
        <AllItems query={query} />
      ) : (
        <AllProjects query={query} />
      )}
    </main>
  );
}
