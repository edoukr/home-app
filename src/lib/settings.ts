import { logDays } from "@/lib/audit-settings";
import type { Db, Doc } from "@/lib/db";

export type Settings = {
  /** An item that runs out within this many days goes on the shopping list. */
  soonDays: number;
  /** Only uses from the last N days count towards how fast an item runs out. */
  windowDays: number;
};

export const SETTINGS_DOC = "household";
export const DEFAULT_SETTINGS: Settings = { soonDays: 3, windowDays: 60 };
export const SOON_RANGE = { min: 1, max: 14 } as const;
export const WINDOW_RANGE = { min: 14, max: 180 } as const;

export const SETTINGS_ERRORS = {
  soonDays: `מספר שלם בין ${SOON_RANGE.min} ל-${SOON_RANGE.max}`,
  windowDays: `מספר שלם בין ${WINDOW_RANGE.min} ל-${WINDOW_RANGE.max}`,
} as const;

export type SettingsInput = {
  soonDays?: string;
  windowDays?: string;
  /** What the form showed when it was opened. A field still equal to it was not touched, so it is not written. */
  baseSoonDays?: string;
  baseWindowDays?: string;
};
export type SettingsErrors = Partial<Record<keyof Settings, string>>;
export type SettingsResult = { ok: true; value: Settings } | { ok: false; errors: SettingsErrors };

function parseDays(raw: string | undefined, range: { min: number; max: number }): number | undefined {
  const text = (raw ?? "").trim();
  if (!/^\d{1,3}$/.test(text)) return undefined;
  const n = Number(text);
  return n >= range.min && n <= range.max ? n : undefined;
}

/** Whole numbers inside the allowed ranges. Empty is not allowed. */
export function validateSettings(input: SettingsInput): SettingsResult {
  const soonDays = parseDays(input.soonDays, SOON_RANGE);
  const windowDays = parseDays(input.windowDays, WINDOW_RANGE);
  const errors: SettingsErrors = {};
  if (soonDays === undefined) errors.soonDays = SETTINGS_ERRORS.soonDays;
  if (windowDays === undefined) errors.windowDays = SETTINGS_ERRORS.windowDays;
  if (soonDays === undefined || windowDays === undefined) return { ok: false, errors };
  return { ok: true, value: { soonDays, windowDays } };
}

type SettingsDoc = Doc & Partial<Record<keyof Settings, unknown>>;

/** The household settings. Anything missing or out of range falls back to the default. */
export async function loadSettings(db: Db): Promise<Settings> {
  const doc = await db.repo<SettingsDoc>("settings").get(SETTINGS_DOC);
  const pick = (key: keyof Settings, range: { min: number; max: number }) => {
    const v = doc?.[key];
    return typeof v === "number" && Number.isInteger(v) && v >= range.min && v <= range.max ? v : DEFAULT_SETTINGS[key];
  };
  return { soonDays: pick("soonDays", SOON_RANGE), windowDays: pick("windowDays", WINDOW_RANGE) };
}

export async function saveSettings(db: Db, input: SettingsInput, actor = "", now: Date = new Date()): Promise<SettingsResult> {
  const result = validateSettings(input);
  if (!result.ok) return result;
  const before = await loadSettings(db);
  const untouched = (value: number, base: string | undefined) => base !== undefined && base.trim() === String(value);
  const value: Settings = {
    soonDays: untouched(result.value.soonDays, input.baseSoonDays) ? before.soonDays : result.value.soonDays,
    windowDays: untouched(result.value.windowDays, input.baseWindowDays) ? before.windowDays : result.value.windowDays,
  };
  await db.repo<SettingsDoc>("settings").set(SETTINGS_DOC, value);
  if (actor) await logDays(db, actor, before, value, now);
  return { ok: true, value };
}

/** Back to the defaults. */
export async function resetSettings(db: Db, actor = "", now: Date = new Date()): Promise<void> {
  const before = actor ? await loadSettings(db) : DEFAULT_SETTINGS;
  await db.repo<SettingsDoc>("settings").set(SETTINGS_DOC, DEFAULT_SETTINGS);
  if (actor) await logDays(db, actor, before, DEFAULT_SETTINGS, now);
}
