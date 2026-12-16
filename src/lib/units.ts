export const UNITS = ["יח׳", "ק״ג", "גרם", "ליטר", "מ״ל"] as const;
export type Unit = (typeof UNITS)[number];
export const DEFAULT_UNIT: Unit = "יח׳";

export function isUnit(value: string): value is Unit {
  return (UNITS as readonly string[]).includes(value);
}

/** How much one − / + tap changes the amount: 100 for גרם and מ״ל, else 1. */
export function stepFor(unit: Unit): number {
  return unit === "גרם" || unit === "מ״ל" ? 100 : 1;
}

/** Round away float noise (0.1 + 0.2) to 2 digits. */
export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const plain = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 2 });

/** 1.5 -> "1.5", 1000 -> "1,000". */
export function formatQuantity(n: number): string {
  return plain.format(round2(n));
}

/** Adds the unit to an already formatted number. No unit text for יח׳. */
export function withUnit(text: string, unit: Unit): string {
  return unit === DEFAULT_UNIT ? text : `${text} ${unit}`;
}

/** Always with the unit, יח׳ included: "3 יח׳", "1.5 ק״ג". For pantry rows. */
export function formatAmountWithUnit(n: number, unit: Unit): string {
  return `${formatQuantity(n)} ${unit}`;
}

/** "1.5 ק״ג", "750 גרם", "3" (יח׳). */
export function formatAmount(n: number, unit: Unit): string {
  return withUnit(formatQuantity(n), unit);
}
