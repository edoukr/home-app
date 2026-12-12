import { recordEvent, type Action, type Change } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { ACTIVE_STATUS, countsText, loadProjectSummaries } from "@/lib/projects";

export const COLLECTION = "repairs";
export const LIMITS = { name: 60, note: 300 } as const;
/** More active projects than this: the היום tab shows this many and a link to the rest. */
export const PROJECT_CARDS = 2;

/** A one-off thing to fix in the house. It belongs to the house: no person on it (PRODUCT.md rules 2 and 4). */
export type Repair = {
  id: string;
  name: string;
  /** "" when there is none. */
  note: string;
  /** ms. */
  createdAt: number;
  /** ms when fixed; missing or null while open. */
  fixedAt?: number | null;
};

export type RepairInput = { name?: string; note?: string };
export type RepairField = keyof RepairInput;
export type RepairErrors = Partial<Record<RepairField, string>>;

export const ERRORS = {
  name: `כותבים מה לתקן (עד ${LIMITS.name} תווים)`,
  note: `עד ${LIMITS.note} תווים`,
} as const;

export type Valid = { ok: true; value: { name: string; note: string } } | { ok: false; errors: RepairErrors };

export function validateRepair(input: RepairInput): Valid {
  const name = (input.name ?? "").trim().replace(/\s+/g, " ");
  const note = (input.note ?? "").trim();
  const errors: RepairErrors = {};
  if (!name || name.length > LIMITS.name) errors.name = ERRORS.name;
  if (note.length > LIMITS.note) errors.note = ERRORS.note;
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { name, note } };
}

/** "נוסף 08/12" (day and month, Asia/Jerusalem). */
export function addedText(createdAt: number): string {
  const parts = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit" }).formatToParts(new Date(createdAt));
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `נוסף ${part("day")}/${part("month")}`;
}

const repo = (db: Db) => db.repo<Repair>(COLLECTION);

async function log(db: Db, actor: string, action: Action, repair: Pick<Repair, "id" | "name">, changes: Change[] = []) {
  if (!actor) return;
  await recordEvent(db, { section: "repairs", action, entityId: repair.id, label: repair.name, changes, actor, source: "ידני" });
}

export type SaveResult = { ok: true; repair: Repair } | { ok: false; errors: RepairErrors } | { ok: false; notFound: true };

export async function addRepair(db: Db, input: RepairInput, now: number = Date.now(), actor = ""): Promise<SaveResult> {
  const result = validateRepair(input);
  if (!result.ok) return result;
  const repair = await repo(db).create({ ...result.value, createdAt: now, fixedAt: null });
  await log(db, actor, "add", repair);
  return { ok: true, repair };
}

/** An open repair, or undefined (missing, or already fixed). */
export async function getRepair(db: Db, id: string): Promise<Repair | undefined> {
  const repair = await repo(db).get(id);
  return repair && repair.fixedAt == null ? repair : undefined;
}

export async function updateRepair(db: Db, id: string, input: RepairInput, actor = ""): Promise<SaveResult> {
  const result = validateRepair(input);
  if (!result.ok) return result;
  const before = await getRepair(db, id);
  if (!before) return { ok: false, notFound: true };
  await repo(db).update(id, result.value);
  const changes: Change[] = [];
  if (before.name !== result.value.name) changes.push({ field: "name", from: before.name, to: result.value.name });
  if (before.note !== result.value.note) changes.push({ field: "note", from: before.note || "—", to: result.value.note || "—" });
  if (changes.length > 0) await log(db, actor, "edit", { id, name: result.value.name }, changes);
  return { ok: true, repair: { ...before, ...result.value } };
}

/** Marks a repair fixed: it leaves the list. False when it was not open. */
export async function fixRepair(db: Db, id: string, now: number = Date.now(), actor = ""): Promise<boolean> {
  const before = await getRepair(db, id);
  if (!before) return false;
  await repo(db).update(id, { fixedAt: now });
  await log(db, actor, "done", before);
  return true;
}

export async function deleteRepair(db: Db, id: string, actor = ""): Promise<void> {
  const before = await repo(db).get(id);
  if (!before) return;
  await repo(db).delete(id);
  await log(db, actor, "delete", before);
}

/** Open repairs, oldest first. */
export async function listOpenRepairs(db: Db): Promise<Repair[]> {
  return (await repo(db).list())
    .filter((r) => r.fixedAt == null)
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

export type ProjectCard = { id: string; name: string; line: string };

export type ServiceExtras = {
  repairs: { id: string; name: string; note: string; added: string }[];
  projects: ProjectCard[];
  /** Active projects in all (the "הכול (n)" link shows when this is above the cards shown). */
  projectTotal: number;
};

/** What the היום tab of שירות shows under the chores. Empty lists mean the section hides. */
export async function loadServiceExtras(db: Db): Promise<ServiceExtras> {
  const [repairs, { active }] = await Promise.all([listOpenRepairs(db), loadProjectSummaries(db)]);
  const working = active.filter((s) => s.project.status === ACTIVE_STATUS);
  return {
    repairs: repairs.map((r) => ({ id: r.id, name: r.name, note: r.note, added: addedText(r.createdAt) })),
    projects: working.slice(0, PROJECT_CARDS).map((s) => ({ id: s.project.id, name: s.project.name, line: countsText(s.counts) })),
    projectTotal: working.length,
  };
}
