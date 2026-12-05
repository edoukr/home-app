import { todayIso } from "@/lib/expenses";
import { ACTIVE_STATUS, DONE_STATUS, type Project, type ProjectSummary } from "@/lib/projects";

/** The three groups shown as tiles above the project list. */
export const GROUPS = ["active", "waiting", "done"] as const;
export type Group = (typeof GROUPS)[number];

export const GROUP_LABELS: Record<Group, string> = { active: "בעבודה", waiting: "מחכים", done: "הושלמו" };
/** Small text under the tile label. */
export const GROUP_HINTS: Record<Group, string> = { active: "פרויקטים", waiting: "פרויקטים", done: "השנה" };

/** Reads the `show` query value. Anything unknown means "all". */
export function parseGroup(raw: string | undefined): Group | undefined {
  return GROUPS.find((g) => g === raw);
}

/** Year (Asia/Jerusalem) a done project was completed. Falls back to its last edit, then its creation. */
export function completedYear(project: Pick<Project, "stageDates" | "updatedAt" | "createdAt">): string {
  const date = project.stageDates[DONE_STATUS];
  if (date) return date.slice(0, 4);
  return todayIso(new Date(project.updatedAt ?? project.createdAt)).slice(0, 4);
}

/** Which tile a project belongs to. Done projects from earlier years belong to no tile. */
export function groupOf(project: Project, year: string): Group | undefined {
  if (project.status === ACTIVE_STATUS) return "active";
  if (project.status !== DONE_STATUS) return "waiting";
  return completedYear(project) === year ? "done" : undefined;
}

export type GroupCounts = Record<Group, number>;

export function groupCounts(projects: readonly Project[], now: Date): GroupCounts {
  const year = todayIso(now).slice(0, 4);
  const counts: GroupCounts = { active: 0, waiting: 0, done: 0 };
  for (const p of projects) {
    const g = groupOf(p, year);
    if (g) counts[g]++;
  }
  return counts;
}

/** Summaries of one group, in the given order. */
export function filterGroup(summaries: readonly ProjectSummary[], group: Group, now: Date): ProjectSummary[] {
  const year = todayIso(now).slice(0, 4);
  return summaries.filter((s) => groupOf(s.project, year) === group);
}

/** Tile link: tapping the chosen tile again goes back to all. */
export function groupHref(group: Group, current: Group | undefined): string {
  return group === current ? "/projects" : `/projects?show=${group}`;
}
