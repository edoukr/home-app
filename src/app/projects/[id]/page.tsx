import { BackLink } from "@/app/back-link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { formatShekel } from "@/lib/expense-month";
import {
  budgetPercent,
  budgetText,
  buildTimeline,
  buyTotal,
  costTotal,
  hasBuyPrice,
  getProject,
  itemLine,
  listProjectCosts,
  listProjectItems,
  overBudget,
  pastText,
  STATUSES,
  type ProjectCost,
  type StageRow,
  type Kind,
  type ProjectItem,
} from "@/lib/projects";
import { listStores, projectDefaultStore, projectItemStore, type Store } from "@/lib/stores";
import { formatDate } from "@/lib/dates";
import { listProjectPhotos, photosForStage, photoStages, photoUrl, type ProjectPhoto } from "@/lib/project-photos";
import { PhotoAdd } from "../photo-add";
import { deletePhotoAction, deleteCostAction, deleteItemAction, deleteProjectAction, toggleItemAction } from "../actions";
import { ConfirmDelete } from "../confirm-delete";
import { CostAdd } from "../cost-add";
import { ItemAdd } from "../item-add";
import { ProjectForm } from "../project-form";

function ItemRow({ item, store }: { item: ProjectItem; store: string }) {
  const line = itemLine(item);
  return (
    <li data-done={item.done}>
      <form action={toggleItemAction}>
        <input type="hidden" name="projectId" value={item.projectId} />
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="done" value={String(!item.done)} />
        <button type="submit" className="todo-check" role="checkbox" aria-checked={item.done} aria-label={line}>
          {item.done ? "✓" : ""}
        </button>
      </form>
      <span className="todo-text">{line}</span>
      {store && <small className="todo-store">{store}</small>}
      <ConfirmDelete
        compact
        action={deleteItemAction}
        fields={{ projectId: item.projectId, id: item.id }}
        label={`מחיקה: ${line}`}
        question="למחוק?"
      />
    </li>
  );
}

function List({
  projectId,
  kind,
  title,
  items,
  total,
  stores,
  resetKey,
}: {
  resetKey: string;
  projectId: string;
  kind: Kind;
  title: string;
  items: ProjectItem[];
  total?: string;
  stores: Store[];
}) {
  return (
    <section aria-labelledby={`list-${kind}`} data-testid={`list-${kind}`}>
      <h2 id={`list-${kind}`} className="section-title">{title}</h2>
      {total && <p className="proj-total" data-testid="buy-total">סה״כ לקנות: <strong>{total}</strong></p>}
      <ItemAdd projectId={projectId} kind={kind} stores={stores} defaultStore={projectDefaultStore(stores)?.name} resetKey={resetKey} />
      {items.length === 0 ? (
        <p className="todo-empty">{kind === "buy" ? "אין מה לקנות." : "אין משימות."}</p>
      ) : (
        <ul className="todo-items">
          {items.map((i) => <ItemRow key={i.id} item={i} store={i.kind === "buy" ? (projectItemStore(i, stores)?.name ?? "") : ""} />)}
        </ul>
      )}
    </section>
  );
}

function StageItem({ row, state }: { row: StageRow; state: "current" | "future" }) {
  return (
    <li className="tl-stage" data-state={state} aria-current={state === "current" ? "step" : undefined}>
      <strong>{row.stage}</strong>
      {row.date && <small>{formatDate(row.date)}</small>}
    </li>
  );
}

function Timeline({ project }: { project: { status: (typeof STATUSES)[number]; stageDates: Partial<Record<(typeof STATUSES)[number], string>> } }) {
  const { past, current, future } = buildTimeline(project);
  return (
    <section aria-labelledby="timeline-title" data-testid="timeline">
      <h2 id="timeline-title" className="section-title">מסלול הפרויקט</h2>
      <ol className="tl">
        {past.length > 0 && (
          <li className="tl-stage" data-state="past">
            <span>{pastText(past)}</span>
          </li>
        )}
        <StageItem row={current} state="current" />
        {future.map((r) => <StageItem key={r.stage} row={r} state="future" />)}
      </ol>
    </section>
  );
}

function Photos({ projectId, status, photos }: { projectId: string; status: (typeof STATUSES)[number]; photos: ProjectPhoto[] }) {
  return (
    <section aria-labelledby="photos-title" data-testid="photos">
      <h2 id="photos-title" className="section-title">תמונות</h2>
      {photoStages(status).map((stage) => {
        const list = photosForStage(photos, stage);
        return (
          <div key={stage} className="photo-stage" data-testid={`photos-${stage}`}>
            <h3>{stage}</h3>
            {list.length > 0 && (
              <ul className="photo-strip">
                {list.map((p, i) => (
                  <li key={p.id}>
                    <a href={photoUrl(p.id)} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photoUrl(p.id)} alt={`${stage}: תמונה ${i + 1}`} loading="lazy" />
                    </a>
                    <ConfirmDelete
                      compact
                      action={deletePhotoAction}
                      fields={{ projectId, id: p.id }}
                      label={`מחיקת תמונה ${i + 1}: ${stage}`}
                      question="למחוק?"
                    />
                  </li>
                ))}
              </ul>
            )}
            <PhotoAdd projectId={projectId} stage={stage} />
          </div>
        );
      })}
    </section>
  );
}

function Budget({ projectId, budget, costs }: { projectId: string; budget: number | null; costs: ProjectCost[] }) {
  const spent = costTotal(costs);
  const text = budgetText(budget, spent);
  const over = overBudget(budget, spent);
  return (
    <section aria-labelledby="costs-title" data-testid="costs">
      <h2 id="costs-title" className="section-title">תקציב ועלויות</h2>
      {text && (
        <p className="proj-total" data-testid="budget-text" data-over={over}>
          <strong>{text}</strong>{over && " · חריגה מהתקציב"}
        </p>
      )}
      {budget !== null && (
        <div className="proj-bar proj-bar-ink" role="img" aria-label={`נוצל ${budgetPercent(budget, spent)}% מהתקציב`}>
          <span style={{ inlineSize: `${budgetPercent(budget, spent)}%` }} data-over={over} />
        </div>
      )}
      <CostAdd projectId={projectId} />
      {costs.length === 0 ? (
        <p className="todo-empty">אין עלויות.</p>
      ) : (
        <ul className="todo-items">
          {costs.map((c) => {
            const line = `${c.text} · ${formatShekel(c.amount)}`;
            return (
              <li key={c.id}>
                <span className="todo-text">{line}</span>
                <ConfirmDelete compact action={deleteCostAction} fields={{ projectId, id: c.id }} label={`מחיקה: ${line}`} question="למחוק?" />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default async function ProjectPage(props: PageProps<"/projects/[id]">) {
  await connection();
  const db = getDb();
  const id = (await props.params).id;
  const justAdded = (await props.searchParams).added === "1";
  const project = await getProject(db, id);
  if (!project) notFound();
  const [items, stores, costs, photos] = await Promise.all([
    listProjectItems(db, id),
    listStores(db),
    listProjectCosts(db, id),
    listProjectPhotos(db, id),
  ]);

  const resetKey = `${items.length}-${costs.length}`;

  return (
    <main>
      <BackLink href="/projects" />
      {justAdded && (
        <div className="flash" role="status">
          <strong>הפרויקט נוסף</strong>
          <a className="button" href="#list-task">הוספת משימה ראשונה</a>
        </div>
      )}
      <header className="room-header" data-paint="sky">
        <h1>{project.name}</h1>
        <p>{project.status}</p>
      </header>
      {project.note && <p className="proj-note">{project.note}</p>}
      <Timeline project={project} />
      <Photos projectId={id} status={project.status} photos={photos} />

      <List resetKey={resetKey} projectId={id} kind="task" title="משימות" stores={stores} items={items.filter((i) => i.kind === "task")} />
      <List
        resetKey={resetKey}
        projectId={id}
        kind="buy"
        stores={stores}
        title="לקנות"
        items={items.filter((i) => i.kind === "buy")}
        total={hasBuyPrice(items) ? formatShekel(buyTotal(items)) : undefined}
      />

      <Budget projectId={id} budget={project.budget} costs={costs} />

      <details className="proj-edit">
        <summary>עריכת פרויקט</summary>
        <ProjectForm
          id={id}
          statuses={STATUSES}
          initial={{
            name: project.name,
            status: project.status,
            note: project.note,
            budget: project.budget === null ? "" : String(project.budget / 100),
            ...Object.fromEntries(STATUSES.map((s, i) => [`date${i}`, project.stageDates[s] ? formatDate(project.stageDates[s]) : ""])),
          }}
          cancelHref="/projects"
        />
      </details>
      <div className="danger-zone">
        <ConfirmDelete
          action={deleteProjectAction}
          fields={{ id }}
          label="מחיקת פרויקט"
          question="למחוק את הפרויקט עם כל המשימות והרשימה?"
        />
      </div>
    </main>
  );
}
