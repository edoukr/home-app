import Link from "next/link";
import { fixRepairAction } from "../repairs/actions";
import { PROJECT_CARDS, type ServiceExtras } from "@/lib/repairs";

/**
 * Under today's chores: repairs, active projects, and the way to the house book.
 * The repairs header always shows (it holds "+ חדש"); the projects section hides when empty.
 */
export function ServiceExtrasView({ extras }: { extras: ServiceExtras }) {
  const { repairs, projects, projectTotal } = extras;
  return (
    <>
      <section className="service-section" aria-labelledby="repairs-title" data-testid="repairs">
        <div className="service-head">
          <h2 id="repairs-title">תיקונים</h2>
          <Link href="/repairs/new" className="button">+ חדש</Link>
        </div>
        {repairs.length > 0 && (
          <ul className="chore-rows">
            {repairs.map((r) => (
              <li key={r.id} className="chore-row" data-testid="repair-row">
                <Link href={`/repairs/${r.id}`} prefetch={false} className="chore-info">
                  <span className="chore-name">{r.name}</span>
                  {r.note && <small className="chore-sub">{r.note}</small>}
                  <small className="chore-sub">{r.added}</small>
                </Link>
                <form action={fixRepairAction}>
                  <input type="hidden" name="id" value={r.id} />
                  <button type="submit" className="button" aria-label={`סימון כתוקן: ${r.name}`}>תוקן</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {projects.length > 0 && (
        <section className="service-section" aria-labelledby="projects-title" data-testid="service-projects">
          <div className="service-head">
            <h2 id="projects-title">פרויקטים</h2>
            {projectTotal > PROJECT_CARDS && <Link href="/projects" className="text-button">הכול ({projectTotal}) ←</Link>}
          </div>
          <ul className="chore-rows">
            {projects.map((p) => (
              <li key={p.id}>
                <Link href={`/projects/${p.id}`} className="proj-card" data-status="בעבודה" data-testid="service-project">
                  <strong className="proj-name">{p.name}</strong>
                  <span className="proj-next"><bdi>{p.line}</bdi></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link href="/house-book" className="service-book" data-testid="house-book-link">
        <strong>ספר הבית</strong>
        <small>אחריות, טכנאים, הוראות ←</small>
      </Link>
    </>
  );
}
