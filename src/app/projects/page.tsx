import Link from "next/link";
import { connection } from "next/server";
import { OrderDayRow } from "../chores/order-day-row";
import { getDb } from "@/lib/db";
import { RoomTabs } from "../room-tabs";
import { RoomBand } from "../room-band";
import { BottomAction } from "../bottom-action";
import { DeletedToast } from "./deleted-toast";
import { ToastKeeper } from "./toast-keeper";
import { LineParts } from "./line-parts";
import { cardParts, deletedProjectName, loadProjectSummaries, type ProjectSummary } from "@/lib/projects";

export const metadata = { title: "שירות · פרויקטים" };

function Card({ s }: { s: ProjectSummary }) {
  const { project, progress } = s;
  const pct = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100);
  const line = cardParts(s);
  const full = project.status === "בעבודה";
  return (
    <li>
      <Link href={`/projects/${project.id}`} className="proj-card" data-status={project.status}>
        <strong className="proj-name">{project.name}</strong>
        {line.length > 0 && <span className="proj-next" data-testid="card-line"><LineParts parts={line} /></span>}
        {full && progress.total > 0 && (
          <span className="proj-progress">
            <span className="proj-bar" aria-hidden="true"><span style={{ inlineSize: `${pct}%` }} /></span>
          </span>
        )}
      </Link>
    </li>
  );
}

export default async function ProjectsPage(props: { searchParams: Promise<{ deleted?: string | string[]; from?: string | string[] }> }) {
  await connection();
  const params = await props.searchParams;
  const db = getDb();
  const deletedId = Array.isArray(params.deleted) ? params.deleted[0] : params.deleted;
  const deletedName = deletedId ? await deletedProjectName(db, deletedId) : undefined;
  const { active, done } = await loadProjectSummaries(db);

  return (
    <main>
      <ToastKeeper toastKey={deletedId && deletedName ? deletedId : ""}>
        {deletedId && deletedName && <DeletedToast key={deletedId} id={deletedId} name={deletedName} />}
      </ToastKeeper>
      <RoomBand room="service" paint="rose" title="שירות" extra={<OrderDayRow />} />
      <RoomTabs room="service" current="projects" />
      <BottomAction href="/projects/new">+ פרויקט</BottomAction>

      {active.length + done.length === 0 ? (
        <div className="empty">
          <strong>עוד אין פרויקטים</strong>
        </div>
      ) : (
        <>
          {[
            { title: "בעבודה", list: active.filter((s) => s.project.status === "בעבודה") },
            { title: "רעיונות", list: active.filter((s) => s.project.status !== "בעבודה") },
          ].map(
            (g) =>
              g.list.length > 0 && (
                <section key={g.title} aria-label={g.title}>
                  <h2 className="section-title">{g.title}</h2>
                  <ul className="proj-list" data-testid={g.title === "בעבודה" ? "active-projects" : "idea-projects"}>
                    {g.list.map((s) => <Card key={s.project.id} s={s} />)}
                  </ul>
                </section>
              ),
          )}
          {done.length > 0 && (
            <details className="proj-done">
              <summary>הושלמו</summary>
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
