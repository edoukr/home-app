import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { listProjects, loadProjectSummaries, progressText, type ProjectSummary } from "@/lib/projects";
import { filterGroup, GROUP_HINTS, GROUP_LABELS, GROUPS, groupCounts, groupHref, parseGroup } from "@/lib/projects-stats";

function Card({ s }: { s: ProjectSummary }) {
  const { project, progress, next } = s;
  const pct = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);
  return (
    <li>
      <Link href={`/projects/${project.id}`} className="proj-card" data-status={project.status}>
        <strong className="proj-name">{project.name}</strong>
        {next && <span className="proj-next">{next}</span>}
        {progress.total > 0 && (
          <span className="proj-progress">
            <span className="proj-bar" aria-hidden="true"><span style={{ inlineSize: `${pct}%` }} /></span>
            <small>{progressText(progress)}</small>
          </span>
        )}
        <span className="proj-status">{project.status}</span>
      </Link>
    </li>
  );
}

export default async function ProjectsPage(props: { searchParams: Promise<{ show?: string }> }) {
  await connection();
  const group = parseGroup((await props.searchParams).show);
  const db = getDb();
  const now = new Date();
  const [{ active, done }, all] = await Promise.all([loadProjectSummaries(db), listProjects(db)]);
  const counts = groupCounts(all, now);
  const shown = group ? filterGroup([...active, ...done], group, now) : undefined;

  return (
    <main>
      <header className="room-header" data-paint="sky">
        <h1>סדנה</h1>
      </header>

      <div className="inv-actions">
        <Link href="/projects/new" className="button">+ פרויקט</Link>
      </div>

      {all.length > 0 && (
        <nav className="proj-tiles" aria-label="סינון לפי מצב">
          {GROUPS.map((g) => (
            <Link
              key={g}
              href={groupHref(g, group)}
              className="proj-tile"
              data-testid={`tile-${g}`}
              aria-current={g === group ? "true" : undefined}
            >
              <strong>{counts[g]}</strong>
              <span>{GROUP_LABELS[g]}</span>
              <small>{GROUP_HINTS[g]}</small>
            </Link>
          ))}
        </nav>
      )}

      {all.length === 0 ? (
        <div className="empty">
          <strong>עוד אין פרויקטים</strong>
          לחצו על ״+ פרויקט״ כדי להתחיל.
        </div>
      ) : shown ? (
        <>
          <Link href="/projects" className="proj-clear">הצגת הכל</Link>
          {shown.length === 0 ? (
            <div className="empty">אין פרויקטים בקבוצה הזו</div>
          ) : (
            <ul className="proj-list" data-testid="filtered-projects">
              {shown.map((s) => <Card key={s.project.id} s={s} />)}
            </ul>
          )}
        </>
      ) : (
        <>
          {active.length > 0 && (
            <ul className="proj-list" data-testid="active-projects">
              {active.map((s) => <Card key={s.project.id} s={s} />)}
            </ul>
          )}
          {done.length > 0 && (
            <details className="proj-done">
              <summary>הושלמו ({done.length})</summary>
              <ul className="proj-list proj-list-done" data-testid="done-projects">
                {done.map((s) => <Card key={s.project.id} s={s} />)}
              </ul>
            </details>
          )}
        </>
      )}
    </main>
  );
}
