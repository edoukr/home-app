const dayMs = 86_400_000;

function utc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Move a date (YYYY-MM-DD) by whole days. */
export function shiftDay(date: string, delta: number): string {
  return new Date(utc(date) + delta * dayMs).toISOString().slice(0, 10);
}

const numeric = new Intl.DateTimeFormat("he-IL", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

/** "03/12/2026" (DD/MM/YYYY, never the phone's own order). */
export function formatDate(date: string): string {
  const part = (type: string) => numeric.formatToParts(utc(date)).find((p) => p.type === type)!.value;
  return `${part("day")}/${part("month")}/${part("year")}`;
}

/** "היום", "אתמול", else "03/12/2026". */
export function dateText(date: string, today: string): string {
  if (date === today) return "היום";
  if (date === shiftDay(today, -1)) return "אתמול";
  return formatDate(date);
}

const weekdayFmt = new Intl.DateTimeFormat("he-IL", { weekday: "long", timeZone: "UTC" });

/** "שישי" for a YYYY-MM-DD date. */
export function weekdayName(date: string): string {
  return weekdayFmt.format(new Date(utc(date))).replace(/^יום /, "");
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / dayMs);
}

const SHORT_DAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

/** "יום ד׳" for a YYYY-MM-DD date. */
export function shortWeekday(date: string): string {
  return `יום ${SHORT_DAYS[new Date(utc(date)).getUTCDay()]}`;
}

/**
 * A date as people say it: "היום", "מחר", "אתמול", else "יום ד׳ 23/12" (short weekday and
 * day/month, one style for every other day). "today" (Asia/Jerusalem) comes from the caller.
 */
export function dayWhen(date: string, today: string): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return "היום";
  if (diff === 1) return "מחר";
  if (diff === -1) return "אתמול";
  const [y, m, d] = date.split("-");
  // Outside the current year the year is shown, so "11/09" never reads as a past date.
  return `${shortWeekday(date)} ${d}/${m}${y === today.slice(0, 4) ? "" : `/${y}`}`;
}

/** "יום שישי" for text typed as 11/12/2026 (or 11.12.26). "" when it is not a real date. */
export function weekdayHint(text: string): string {
  const m = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\s*$/.exec(text);
  if (!m) return "";
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  const iso = `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (new Date(utc(iso)).toISOString().slice(0, 10) !== iso) return "";
  return `יום ${weekdayName(iso)}`;
}
