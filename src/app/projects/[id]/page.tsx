import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { formatShekel } from "@/lib/expense-month";
import {
  buyTotal,
  getProject,
  itemLine,
  listProjectItems,
  STATUSES,
  type Kind,
  type ProjectItem,
} from "@/lib/projects";
import { deleteItemAction, deleteProjectAction, toggleItemAction } from "../actions";
import { ConfirmDelete } from "../confirm-delete";
import { ItemAdd } from "../item-add";
import { ProjectForm } from "../project-form";

function ItemRow({ item }: { item: ProjectItem }) {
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
}: {
  projectId: string;
  kind: Kind;
  title: string;
  items: ProjectItem[];
  total?: string;
}) {
  return (
    <section aria-labelledby={`list-${kind}`} data-testid={`list-${kind}`}>
      <h2 id={`list-${kind}`} className="section-title">{title}</h2>
      {total && <p className="proj-total" data-testid="buy-total">סה״כ לקנות: <strong>{total}</strong></p>}
      <ItemAdd projectId={projectId} kind={kind} />
      {items.length === 0 ? (
        <p className="todo-empty">{kind === "buy" ? "אין מה לקנות." : "אין משימות."}</p>
      ) : (
        <ul className="todo-items">
          {items.map((i) => <ItemRow key={i.id} item={i} />)}
        </ul>
      )}
    </section>
  );
}

export default async function ProjectPage(props: PageProps<"/projects/[id]">) {
  await connection();
  const db = getDb();
  const id = (await props.params).id;
  const project = await getProject(db, id);
  if (!project) notFound();
  const items = await listProjectItems(db, id);

  return (
    <main>
      <Link href="/projects" className="back">→ פרויקטים</Link>
      <header className="room-header" data-paint="sky">
        <h1>{project.name}</h1>
        <p>{project.status}</p>
      </header>
      {project.note && <p className="proj-note">{project.note}</p>}

      <List projectId={id} kind="task" title="משימות" items={items.filter((i) => i.kind === "task")} />
      <List
        projectId={id}
        kind="buy"
        title="לקנות"
        items={items.filter((i) => i.kind === "buy")}
        total={formatShekel(buyTotal(items))}
      />

      <details className="proj-edit">
        <summary>עריכת פרויקט</summary>
        <ProjectForm
          id={id}
          statuses={STATUSES}
          initial={{ name: project.name, status: project.status, note: project.note }}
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
