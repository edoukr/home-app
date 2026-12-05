import { COLLECTION, type AuditEvent } from "@/lib/audit";
import { projectSnapshot } from "@/lib/audit-projects";
import { formatDate } from "@/lib/dates";
import type { Db } from "@/lib/db";
import { LIST_ORDER, listProjects, STATUSES as STAGES } from "@/lib/projects";

export const STATUSES = ["active", "removed"] as const;
export const STATUS_NAMES: Record<(typeof STATUSES)[number], string> = { active: "קיימים", removed: "נמחקו" };

export type ProjectFilter = { q?: string; stage?: string; status?: string };

export type ProjectRow = {
  id: string;
  name: string;
  stage: string;
  /** "נוצר 01/12/2026 · בשלב הזה מ־03/12/2026". */
  dates: string;
  /** Deleted: no page to open. */
  removed: boolean;
};

export type ProjectsView = {
  rows: ProjectRow[];
  count: number;
  stages: readonly string[];
  filter: { q: string; stage: string; status: string };
};

const datesText = (created: string, since: string) =>
  since ? `נוצר ${formatDate(created)} · בשלב הזה מ־${formatDate(since)}` : `נוצר ${formatDate(created)}`;

/** Every project, also the deleted ones (read from their delete events, newest delete first), filtered. */
export async function loadAllProjects(db: Db, filter: ProjectFilter = {}): Promise<ProjectsView> {
  const [projects, events] = await Promise.all([
    listProjects(db),
    db.repo<AuditEvent>(COLLECTION).list({ where: [{ field: "section", op: "==", value: "projects" }] }),
  ]);
  const live = new Set(projects.map((p) => p.id));
  const removedRows = new Map<string, ProjectRow>();
  const deletes = events.filter((x) => x.action === "delete" && x.snapshot && !live.has(x.entityId));
  for (const e of deletes.sort((a, b) => b.at.localeCompare(a.at))) {
    const s = e.snapshot!;
    if (!removedRows.has(e.entityId)) {
      removedRows.set(e.entityId, { id: e.entityId, name: e.label, stage: s.stage, dates: datesText(s.created, s.since), removed: true });
    }
  }
  const rank = (stage: string) => LIST_ORDER.findIndex((s) => s === stage);
  const all: ProjectRow[] = [
    ...projects
      .sort((a, b) => rank(a.status) - rank(b.status) || a.name.localeCompare(b.name, "he"))
      .map((p) => {
        const snap = projectSnapshot(p);
        return { id: p.id, name: p.name, stage: p.status, dates: datesText(snap.created, snap.since), removed: false };
      }),
    ...[...removedRows.values()].sort((a, b) => a.name.localeCompare(b.name, "he")),
  ];

  const q = (filter.q ?? "").trim().toLowerCase();
  const stage = STAGES.find((s) => s === filter.stage) ?? "";
  const status = STATUSES.find((s) => s === filter.status) ?? "";
  const rows = all.filter(
    (r) =>
      (!stage || r.stage === stage) &&
      (!status || r.removed === (status === "removed")) &&
      (!q || `${r.name} ${r.stage}`.toLowerCase().includes(q)),
  );
  return { rows, count: rows.length, stages: STAGES, filter: { q: filter.q ?? "", stage, status } };
}
