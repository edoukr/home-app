import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadProjectSummaries, progressText, type ProjectSummary } from "@/lib/projects";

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

export default async function ProjectsPage() {
  await connection();
  const { active, done } = await loadProjectSummaries(getDb());

  return (
    <main>
      <BackLink href="/" />
      <header className="room-header" data-paint="sky">
        <h1>פרויקטים</h1>
        <p>סטודיו</p>
      </header>

      <div className="inv-actions">
        <Link href="/projects/new" className="button">+ פרויקט</Link>
      </div>

      {active.length === 0 && done.length === 0 ? (
        <div className="empty">
          <strong>עוד אין פרויקטים</strong>
          לחצו על ״+ פרויקט״ כדי להתחיל.
        </div>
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
