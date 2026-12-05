import { recordEvent, type Action, type Change, type Snapshot } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { todayIso } from "@/lib/expenses";
import type { Project } from "@/lib/projects";

type Named = Pick<Project, "id" | "name">;

/** One project event, only when we know who did it (an email). The entity is always the project. */
export async function logProject(
  db: Db,
  actor: string,
  action: Action,
  project: Named,
  label: string = project.name,
  changes: Change[] = [],
  now: Date = new Date(),
  snapshot?: Snapshot,
): Promise<void> {
  if (!actor) return;
  await recordEvent(db, { section: "projects", action, entityId: project.id, label, changes, snapshot, actor, source: "ידני" }, now);
}

/** "סלון · משימה: לצבוע". */
export const taskLabel = (project: Named, text: string) => `${project.name} · משימה: ${text}`;

/** "סלון · לקנות: צבע". */
export const buyLabel = (project: Named, text: string) => `${project.name} · לקנות: ${text}`;

/** "סלון · עלות: צבע · ₪50". */
export const costLabel = (project: Named, text: string, amount: string) => `${project.name} · עלות: ${text} · ${amount}`;

/** "סלון · תמונה (בעבודה)". */
export const photoLabel = (project: Named, stage: string) => `${project.name} · תמונה (${stage})`;

/** A rename and a stage change are two events: the name is one thing, the stage is another. */
export async function logProjectSave(
  db: Db,
  actor: string,
  before: Pick<Project, "id" | "name" | "status">,
  after: Pick<Project, "name" | "status">,
  now: Date = new Date(),
): Promise<void> {
  const project = { id: before.id, name: after.name };
  if (before.name !== after.name) {
    await logProject(db, actor, "edit", project, after.name, [{ field: "name", from: before.name, to: after.name }], now);
  }
  if (before.status !== after.status) {
    await logProject(db, actor, "stage", project, after.name, [{ field: "status", from: before.status, to: after.status }], now);
  }
}

/** What the full list shows for a deleted project: its stage and dates (YYYY-MM-DD). */
export function projectSnapshot(project: Pick<Project, "status" | "stageDates" | "createdAt">): Snapshot {
  return {
    stage: project.status,
    created: todayIso(new Date(project.createdAt)),
    since: project.stageDates[project.status] ?? "",
  };
}
