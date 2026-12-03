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
