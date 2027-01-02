import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { LineParts } from "../line-parts";
import { notFound } from "next/navigation";
import { deletedProjectName } from "@/lib/projects";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { formatShekel } from "@/lib/expense-month";
import {
  budgetPercent,
  moneyParts,
  countItems,
  DONE_STATUS,
  nextStage,
  openItemsText,
  stageMovedText,
  statusLine,
  plannedTotal,
  buildTimeline,
  boughtCosts,
  spentTotal,
  decodeStageState,
  droppedStages,
  itemFormValues,
  getProject,
  itemLine,
  priceLabel,
  listProjectCosts,
  listProjectItems,
  overBudget,
  pastText,
  projectFormValues,
  STATUSES,
  type ProjectCost,
  type StageRow,
  type Kind,
  type ProjectItem,
} from "@/lib/projects";
import { listStores, projectDefaultStore, projectItemStore, type Store } from "@/lib/stores";
import { formatDate } from "@/lib/dates";
import { todayIso } from "@/lib/expenses";
import { listProjectPhotos, photosForStage, photoStages, type ProjectPhoto } from "@/lib/project-photos";
import { PhotoAdd } from "../photo-add";
import { PhotoStrip } from "../photo-strip";
import { deletePhotoAction, deleteProjectAction } from "../actions";
import { ItemSection } from "../item-list";
import { ConfirmDelete } from "../confirm-delete";
import { CostAdd } from "../cost-add";
import { UndoHost } from "../undo-host";
import { ProjectToast } from "../project-toast";
import { StageButton } from "../stage-button";
import { SavedToast } from "../saved-toast";
import { ToastKeeper } from "../toast-keeper";
import { CostList } from "../cost-list";
import { ProjectForm, type ProjectValues } from "../project-form";

export async function generateMetadata(props: PageProps<"/projects/[id]">) {
  await connection();
  const id = (await props.params).id;
  const db = getDb();
  const project = await getProject(db, id);
  if (project) return { title: project.name };
  if (await deletedProjectName(db, id)) return { title: "הפרויקט נמחק" };
  return { title: "פרויקט" };
}

function List({
  projectId,
  kind,
  title,
  items,
  stores,
  resetKey,
}: {
  resetKey: string;
  projectId: string;
  kind: Kind;
  title: string;
  items: ProjectItem[];
  stores: Store[];
}) {
  return (
    <section aria-labelledby={`list-${kind}`} data-testid={`list-${kind}`}>
      <h2 id={`list-${kind}`} className="section-title">{title}</h2>
      <ItemSection
        projectId={projectId}
        kind={kind}
        resetKey={resetKey}
        items={items.map((i) => ({
          id: i.id,
          projectId: i.projectId,
          done: i.done,
          createdAt: i.createdAt,
          line: itemLine(i),
          priceLabel: priceLabel(i.price),
          store: i.kind === "buy" ? (projectItemStore(i, stores)?.name ?? "") : "",
          kind: i.kind,
          ...itemFormValues(i),
        }))}
        stores={stores.map((s) => ({ id: s.id, name: s.name }))}
        defaultStore={projectDefaultStore(stores)?.name}
        foldDone={kind === "task"}
      />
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

function Photos({ projectId, status, photos, resetKey }: { resetKey: string; projectId: string; status: (typeof STATUSES)[number]; photos: ProjectPhoto[] }) {
  return (
    <section aria-labelledby="photos-title" data-testid="photos">
      <div className="section-head">
        <h2 id="photos-title" className="section-title">תמונות</h2>
        <PhotoAdd projectId={projectId} stage={status} resetKey={resetKey} />
      </div>
      {photoStages(status).map((stage) => {
        const list = photosForStage(photos, stage);
        if (list.length === 0) return null;
        return (
          <div key={stage} className="photo-stage" data-testid={`photos-${stage}`}>
            <h3>{stage}</h3>
            <PhotoStrip
              photos={list.map((p, i) => ({ id: p.id, alt: `${stage}: תמונה ${i + 1}` }))}
              actions={list.map((p, i) => (
                <ConfirmDelete
                  key={p.id}
                  compact
                  action={deletePhotoAction}
                  fields={{ projectId, id: p.id }}
                  label={`מחיקת תמונה ${i + 1}: ${stage}`}
                  question="למחוק?"
                />
              ))}
            />
          </div>
        );
      })}
    </section>
  );
}

/** The one money line and its bar, right under the title. */
function MoneyLine({ budget, costs, items, finished }: { budget: number | null; costs: ProjectCost[]; items: ProjectItem[]; finished: boolean }) {
  const spent = spentTotal(costs, items);
  // Open items on a finished project will not be bought: no "still to buy".
  const parts = moneyParts(budget, spent, finished ? null : plannedTotal(items));
  const over = overBudget(budget, spent);
  return (
    <>
      {parts.length > 0 && (
        <p className="proj-total budget-line" data-testid="budget-text" data-over={over}>
          {/* Each part stays whole; each amount keeps its own ₪ side inside the RTL sentence. */}
          <strong><LineParts parts={parts} amounts /></strong>
        </p>
      )}
      {budget !== null && (
        <div className="proj-bar proj-bar-ink" role="img" aria-label={`נוצל ${budgetPercent(budget, spent)}% מהתקציב`}>
          <span style={{ inlineSize: `${budgetPercent(budget, spent)}%` }} data-over={over} />
        </div>
      )}
    </>
  );
}

function Budget({ projectId, costs, items, stores, resetKey }: { resetKey: string; projectId: string; costs: ProjectCost[]; items: ProjectItem[]; stores: Store[] }) {
  // Bought to-buy items with a price count here without typing them again.
  const boughtIds = new Set(boughtCosts(items).map((b) => b.id));
  const bought = items.filter((i) => boughtIds.has(i.id));
  return (
    <section aria-labelledby="costs-title" data-testid="costs">
      <h2 id="costs-title" className="section-title">תקציב ועלויות</h2>
      <CostAdd projectId={projectId} resetKey={resetKey} />
      {costs.length === 0 && bought.length === 0 ? (
        <p className="todo-empty">אין עלויות.</p>
      ) : (
        <CostList
          costs={costs.map((c) => ({
            id: c.id,
            projectId,
            text: c.text,
            amount: String(c.amount / 100),
            amountLabel: formatShekel(c.amount),
            line: `${c.text} · ${formatShekel(c.amount)}`,
          }))}
          bought={bought.map((i) => ({
            id: i.id,
            projectId: i.projectId,
            done: i.done,
            createdAt: i.createdAt,
            line: itemLine(i),
            priceLabel: priceLabel(i.price),
            store: "",
            kind: i.kind,
            ...itemFormValues(i),
          }))}
          stores={stores.map((s) => ({ id: s.id, name: s.name }))}
          defaultStore={projectDefaultStore(stores)?.name}
        />
      )}
    </section>
  );
}

export default async function ProjectPage(props: PageProps<"/projects/[id]">) {
  await connection();
  const db = getDb();
  const id = (await props.params).id;
  const justAdded = (await props.searchParams).added === "1";
  const savedParam = (await props.searchParams).saved;
  const saved = Array.isArray(savedParam) ? savedParam[0] : savedParam;
  const undoParam = (await props.searchParams).undo;
  const undoText = (Array.isArray(undoParam) ? undoParam[0] : undoParam) ?? "";
  const movedParam = (await props.searchParams).moved;
  const moved = Array.isArray(movedParam) ? movedParam[0] : movedParam;
  const project = await getProject(db, id);
  if (!project) {
    // Deleted (and can still be restored): say so, instead of a bare "not found".
    if (await deletedProjectName(db, id)) {
      return (
        <main>
          <BackLink href="/projects" />
          <header className="room-header" data-paint="rose"><h1>הפרויקט נמחק</h1></header>
          <p className="todo-empty" data-testid="project-gone"><Link href="/projects">לפרויקטים</Link></p>
        </main>
      );
    }
    notFound();
  }
  // What the move back dropped: stages that had a date before and are later than the stage now.
  const before = decodeStageState(undoText);
  const dropped = before ? droppedStages(before, project.status) : [];
  const [items, stores, costs, photos] = await Promise.all([
    listProjectItems(db, id),
    listStores(db),
    listProjectCosts(db, id),
    listProjectPhotos(db, id),
  ]);

  const showAdded = justAdded && !items.some((i) => i.kind === "task");
  const showMoved = Boolean(moved && before);
  // One toast per event; ToastKeeper keeps it on screen after its URL params are dropped.
  const toastKey = saved ? `saved-${saved}` : showAdded ? "added" : showMoved ? `moved-${moved}` : "";
  const toast = saved ? (
    <SavedToast key={saved} projectId={id} dropped={dropped} undo={dropped.length > 0 ? undoText : ""} />
  ) : showAdded ? (
    <ProjectToast key="added" projectId={id} message="הפרויקט נוסף" firstTask />
  ) : showMoved ? (
    <ProjectToast key={moved} projectId={id} message={stageMovedText(project.status)} undo={undoText} />
  ) : null;

  const step = nextStage(project.status);
  const resetKey = `${items.length}-${items.filter((i) => i.done).length}-${costs.length}-${photos.length}`;

  return (
    <UndoHost>
    <main>
      <BackLink href="/projects" />
      <ToastKeeper toastKey={toastKey} dropKey={items.some((i) => i.kind === "task") ? "added" : ""}>{toast}</ToastKeeper>
      <header className="room-header" data-paint="rose">
        <h1>{project.name}</h1>
      </header>
      {step && <StageButton projectId={id} label={step.label} finishing={step.stage === DONE_STATUS} openText={openItemsText(countItems(items))} hasTasks={countItems(items).openTasks > 0} hasBuys={countItems(items).toBuy > 0} />}
      <p className="proj-line" data-testid="status-line">
        <bdi>{statusLine(project, todayIso(new Date()))}</bdi>
      </p>
      <MoneyLine budget={project.budget} costs={costs} items={items} finished={project.status === DONE_STATUS} />
      {project.note && <p className="proj-note">{project.note}</p>}

      <List resetKey={resetKey} projectId={id} kind="task" title="משימות" stores={stores} items={items.filter((i) => i.kind === "task")} />
      <List
        resetKey={resetKey}
        projectId={id}
        kind="buy"
        stores={stores}
        title="לקנות"
        items={items.filter((i) => i.kind === "buy")}
      />

      <Budget projectId={id} costs={costs} items={items} stores={stores} resetKey={resetKey} />
      <Photos projectId={id} status={project.status} photos={photos} resetKey={resetKey} />

      <details className="proj-edit">
        <summary>עריכת פרויקט</summary>
        <Timeline project={project} />
        <ProjectForm
          id={id}
          statuses={STATUSES}
          initial={projectFormValues(project) as ProjectValues}
          cancelHref="/projects"
        />
      </details>
      <div className="danger-zone">
        <ConfirmDelete
          action={deleteProjectAction}
          fields={{ id }}
          label="מחיקת פרויקט"
          question={`למחוק את הפרויקט ${project.name}, עם כל המשימות והרשימה?`}
        />
      </div>
    </main>
    </UndoHost>
  );
}
