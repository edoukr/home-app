import type { Db } from "@/lib/db";
import { addChore, clock, deleteChore, getChore, updateChore } from "@/lib/chores";
import { daysBetween, formatDate } from "@/lib/dates";

/** An appliance or system in the house: when bought, warranty, who fixes it, upkeep. */
export type Appliance = {
  id: string;
  name: string;
  place: string;
  /** YYYY-MM-DD or "". */
  boughtOn: string;
  /** YYYY-MM-DD or "". */
  warrantyUntil: string;
  techName: string;
  /** Normalized, e.g. "050-1234567", or "". */
  techPhone: string;
  notes: string;
  /** Upkeep every N months (1-12), or null. */
  maintMonths: number | null;
  /** What to do, e.g. "החלפת פילטר". */
  maintTask: string;
  /** The chore made from the upkeep, or "". */
  choreId: string;
  createdAt: number;
};

export type ApplianceInput = {
  name?: string;
  place?: string;
  boughtOn?: string;
  warrantyUntil?: string;
  techName?: string;
  techPhone?: string;
  notes?: string;
  maintTask?: string;
  maintEvery?: string;
};
export type ApplianceField = keyof ApplianceInput;
export type ApplianceErrors = Partial<Record<ApplianceField, string>>;
export type ApplianceValues = Omit<Appliance, "id" | "choreId" | "createdAt">;

export const LIMITS = { name: 60, place: 40, techName: 40, notes: 500, maintTask: 30 } as const;
export const MAX_MAINT_MONTHS = 12;
export const MAX_WARRANTY_MONTHS = 240;
export const DEFAULT_TASK = "תחזוקה";
export const SOON_DAYS = 60;

// ---------- Dates ----------

function isoOf(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * A typed date as people write it: 03/12/2026, 3.12.26, 3-12-2026 (day first), or 2026-12-03.
 * Returns YYYY-MM-DD, or null when it is not a real date.
 */
export function parseDateInput(raw: string): string | null {
  const text = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) return isoOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const local = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})$/.exec(text);
  if (!local) return null;
  const year = Number(local[3]);
  return isoOf(local[3].length === 2 ? 2000 + year : year, Number(local[2]), Number(local[1]));
}

/** Add whole months to a date; a day that does not exist (31 + 1 month) goes to the end of that month. */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return isoOf(year, month, Math.min(d, last))!;
}

// ---------- Durations ("שנתיים", "2 years", "18 חודשים") ----------

const NUMBER = String.raw`(\d+(?:\.\d+)?|\.\d+|\d+/\d+)`;
const YEAR_UNIT = String.raw`(?:שנה|שנים|שנות|years?|yrs?|y)`;
const MONTH_UNIT = String.raw`(?:חודש|חודשים|חודשי|months?|mos?|m)`;
const WORDS: Record<string, number> = { שנה: 12, שנתיים: 24, חודש: 1, חודשיים: 2, "חצי שנה": 6, year: 12, month: 1 };
const YEAR_AND_HALF = new RegExp(`^(?:(שנה|שנתיים)|(\\d+) ?${YEAR_UNIT}) ?ו-?חצי$`);
const WITH_UNIT = new RegExp(`^${NUMBER} ?(?:(${YEAR_UNIT})|${MONTH_UNIT})$`);

function numberOf(text: string): number {
  const slash = text.split("/");
  return slash.length === 2 ? Number(slash[0]) / Number(slash[1]) : Number(text);
}

/**
 * A length of time in whole months: שנה, שנתיים, חצי שנה, שנה וחצי, 3 שנים, 1.5 שנים, 1,5 years,
 * ½ שנה, 1/2 שנה, 6 חודשים, חודשיים, 24 months. Null when it is not one (a bare number is not).
 */
export function parseMonths(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(/\s+/g, " ").replace(",", ".").replace("½", ".5");
  if (text in WORDS) return WORDS[text];
  const half = YEAR_AND_HALF.exec(text);
  if (half) return (half[1] ? WORDS[half[1]] : Number(half[2]) * 12) + 6;
  const match = WITH_UNIT.exec(text);
  if (!match) return null;
  const months = numberOf(match[1]) * (match[2] ? 12 : 1);
  return months > 0 && Math.abs(months - Math.round(months)) < 1e-9 ? Math.round(months) : null;
}

// ---------- Phone ----------

/** An Israeli phone as typed (050-123 4567, +972 50 123 4567, 03-1234567, 1-800-...) to "050-1234567". Null when not a phone. */
export function normalizePhone(raw: string): string | null {
  let digits = raw.replace(/[\s\-().]/g, "");
  digits = digits.replace(/^(?:\+|00)?972/, "0");
  if (/^1(?:700|800|599)\d{6}$/.test(digits)) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  if (/^0(?:[57]\d|[23489])\d{7}$/.test(digits)) {
    return digits.length === 10 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : `${digits.slice(0, 2)}-${digits.slice(2)}`;
  }
  return null;
}

/** "tel:0501234567" for a stored phone. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/-/g, "")}`;
}

// ---------- Warranty text ----------

export type WarrantyTone = "ok" | "soon" | "ended" | "none";

/** "באחריות עד 03/12/2027", "האחריות נגמרה ב-03/12/2025", or "אין תאריך אחריות". */
export function warranty(until: string, today: string): { text: string; tone: WarrantyTone } {
  if (!until) return { text: "אין תאריך אחריות", tone: "none" };
  const left = daysBetween(today, until);
  if (left < 0) return { text: `האחריות נגמרה ב-${formatDate(until)}`, tone: "ended" };
  if (left > SOON_DAYS) return { text: `באחריות עד ${formatDate(until)}`, tone: "ok" };
  const when = left === 0 ? "היום" : left === 1 ? "מחר" : `עוד ${left} ימים`;
  return { text: `באחריות עד ${formatDate(until)} (${when})`, tone: "soon" };
}

/** "כל 3 חודשים" and so on. */
export function maintText(months: number): string {
  if (months === 1) return "כל חודש";
  if (months === 2) return "כל חודשיים";
  return months === 12 ? "כל שנה" : `כל ${months} חודשים`;
}

// ---------- Validation ----------

export const ERRORS = {
  name: `כותבים שם (עד ${LIMITS.name} תווים)`,
  place: `עד ${LIMITS.place} תווים`,
  boughtOn: "תאריך כמו 03/12/2026",
  warrantyUntil: "תאריך כמו 03/12/2027, או כמה זמן: שנתיים, 24 חודשים",
  warrantyNeedsBought: "כדי לחשב אחריות מכמה זמן, צריך גם תאריך קנייה",
  techName: `עד ${LIMITS.techName} תווים`,
  techPhone: "מספר טלפון ישראלי, כמו 050-1234567",
  notes: `עד ${LIMITS.notes} תווים`,
  maintTask: `עד ${LIMITS.maintTask} תווים`,
  choreName: "השם והמשימה ביחד ארוכים מדי למטלה, מקצרים אחד מהם",
  maintEvery: `כל כמה חודשים: מספר בין 1 ל-${MAX_MAINT_MONTHS}, או למשל חצי שנה`,
} as const;

export type ValidateResult = { ok: true; value: ApplianceValues } | { ok: false; errors: ApplianceErrors };

function monthsEvery(raw: string): number | null {
  const months = /^\d{1,2}$/.test(raw) ? Number(raw) : parseMonths(raw);
  return months !== null && months >= 1 && months <= MAX_MAINT_MONTHS ? months : null;
}

const trimmed = (v: string | undefined) => (v ?? "").trim();

export function validateAppliance(input: ApplianceInput): ValidateResult {
  const errors: ApplianceErrors = {};
  const name = trimmed(input.name);
  if (!name || name.length > LIMITS.name) errors.name = ERRORS.name;
  const place = trimmed(input.place);
  if (place.length > LIMITS.place) errors.place = ERRORS.place;
  const techName = trimmed(input.techName);
  if (techName.length > LIMITS.techName) errors.techName = ERRORS.techName;
  const notes = trimmed(input.notes);
  if (notes.length > LIMITS.notes) errors.notes = ERRORS.notes;
  const maintTask = trimmed(input.maintTask);
  if (maintTask.length > LIMITS.maintTask) errors.maintTask = ERRORS.maintTask;

  let boughtOn = "";
  const rawBought = trimmed(input.boughtOn);
  if (rawBought) {
    const parsed = parseDateInput(rawBought);
    if (parsed) boughtOn = parsed;
    else errors.boughtOn = ERRORS.boughtOn;
  }

  let warrantyUntil = "";
  const rawWarranty = trimmed(input.warrantyUntil);
  if (rawWarranty) {
    const date = parseDateInput(rawWarranty);
    const months = date ? null : parseMonths(rawWarranty);
    if (date) warrantyUntil = date;
    else if (months === null || months > MAX_WARRANTY_MONTHS) errors.warrantyUntil = ERRORS.warrantyUntil;
    else if (boughtOn) warrantyUntil = addMonths(boughtOn, months);
    else errors.warrantyUntil = ERRORS.warrantyNeedsBought;
  }

  let techPhone = "";
  const rawPhone = trimmed(input.techPhone);
  if (rawPhone) {
    const phone = normalizePhone(rawPhone);
    if (phone) techPhone = phone;
    else errors.techPhone = ERRORS.techPhone;
  }

  let maintMonths: number | null = null;
  const rawEvery = trimmed(input.maintEvery);
  if (rawEvery) {
    maintMonths = monthsEvery(rawEvery.toLowerCase());
    if (maintMonths === null) errors.maintEvery = ERRORS.maintEvery;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, place, boughtOn, warrantyUntil, techName, techPhone, notes, maintMonths, maintTask } };
}

// ---------- Storage ----------

const repo = (db: Db) => db.repo<Appliance>("appliances");

export type SaveResult =
  | { ok: true; appliance: Appliance }
  | { ok: false; errors: ApplianceErrors }
  | { ok: false; notFound: true };

/**
 * The upkeep chore is made, changed or removed to match the appliance.
 * Returns its id ("" when there is none), or null when the chore name is not valid (too long).
 */
async function syncChore(db: Db, v: ApplianceValues, choreId: string, now: number, actor: string): Promise<string | null> {
  if (v.maintMonths === null) {
    if (choreId) await deleteChore(db, choreId, actor);
    return "";
  }
  const input = { name: `${v.maintTask || DEFAULT_TASK} - ${v.name}`, intervalDays: String(v.maintMonths * 30) };
  const existing = choreId ? await getChore(db, choreId) : undefined;
  const result = existing
    ? await updateChore(db, choreId, { ...input, effort: existing.effort, minutes: existing.minutes ? String(existing.minutes) : "" }, actor)
    : await addChore(db, { ...input, effort: "small" }, now, actor);
  return result.ok ? result.chore.id : null;
}

async function save(db: Db, v: ApplianceValues, existing: Appliance | undefined, now: number, actor: string): Promise<SaveResult> {
  const choreId = await syncChore(db, v, existing?.choreId ?? "", now, actor);
  if (choreId === null) return { ok: false, errors: { maintTask: ERRORS.choreName } };
  const data = { ...v, choreId, createdAt: existing?.createdAt ?? now };
  if (!existing) return { ok: true, appliance: await repo(db).create(data) };
  await repo(db).set(existing.id, data);
  return { ok: true, appliance: { id: existing.id, ...data } };
}

export async function addAppliance(db: Db, input: ApplianceInput, now: number = clock(), actor = ""): Promise<SaveResult> {
  const result = validateAppliance(input);
  if (!result.ok) return result;
  return save(db, result.value, undefined, now, actor);
}

export async function updateAppliance(db: Db, id: string, input: ApplianceInput, actor = ""): Promise<SaveResult> {
  const result = validateAppliance(input);
  if (!result.ok) return result;
  const existing = await repo(db).get(id);
  if (!existing) return { ok: false, notFound: true };
  return save(db, result.value, existing, clock(), actor);
}

/** Deletes the appliance and the upkeep chore made from it. */
export async function deleteAppliance(db: Db, id: string, actor = ""): Promise<void> {
  const existing = await repo(db).get(id);
  if (!existing) return;
  if (existing.choreId) await deleteChore(db, existing.choreId, actor);
  await repo(db).delete(id);
}

export async function getAppliance(db: Db, id: string): Promise<Appliance | undefined> {
  return repo(db).get(id);
}

/** All appliances by name. */
export async function listAppliances(db: Db): Promise<Appliance[]> {
  return (await repo(db).list()).sort((a, b) => a.name.localeCompare(b.name, "he"));
}

export type ApplianceRow = {
  id: string;
  name: string;
  place: string;
  warranty: string;
  tone: WarrantyTone;
  techName: string;
  techPhone: string;
  upkeep: string;
};

export function rowOf(a: Appliance, today: string): ApplianceRow {
  const w = warranty(a.warrantyUntil, today);
  return {
    id: a.id,
    name: a.name,
    place: a.place,
    warranty: w.text,
    tone: w.tone,
    techName: a.techName,
    techPhone: a.techPhone,
    upkeep: a.maintMonths ? `${a.maintTask || DEFAULT_TASK} ${maintText(a.maintMonths)}` : "",
  };
}
