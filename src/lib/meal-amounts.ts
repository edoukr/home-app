import { DEFAULT_UNIT, formatAmount, round2, type Unit } from "@/lib/units";

/** An ingredient line split into an optional amount and the name: "1 ק״ג עגבניות". */
export type ParsedLine = { name: string; qty: number | null; unit: Unit };

const UNIT_WORDS: Record<string, Unit> = {
  קג: "ק״ג",
  קילו: "ק״ג",
  גרם: "גרם",
  גר: "גרם",
  ליטר: "ליטר",
  מל: "מ״ל",
};

const LINE = /^(\d+(?:\.\d+)?)\s+(?:(\S+)\s+)?(.+)$/;

/** "6 ביצים" -> 6 ביצים; "1 ק״ג עגבניות" -> 1 ק״ג עגבניות; "מלפפון" -> no amount. */
export function parseLine(text: string): ParsedLine {
  const clean = text.trim().replace(/\s+/g, " ");
  const m = LINE.exec(clean);
  if (!m || !(Number(m[1]) > 0)) return { name: clean, qty: null, unit: DEFAULT_UNIT };
  const unit = m[2] ? UNIT_WORDS[m[2].replace(/["'׳״.]/g, "")] : undefined;
  const name = unit ? m[3] : m[2] ? `${m[2]} ${m[3]}` : m[3];
  return { name, qty: Number(m[1]), unit: unit ?? DEFAULT_UNIT };
}

/** A plain number to type back in: no grouping, no float noise. */
function plain(n: number): string {
  return String(round2(n));
}

/** The line as it is typed: "6 ביצים", "1.5 ק״ג עגבניות". */
export function lineText(p: ParsedLine): string {
  if (p.qty === null) return p.name;
  return `${plain(p.qty)} ${p.unit === DEFAULT_UNIT ? "" : `${p.unit} `}${p.name}`;
}

/** The amount alone, for showing: "6", "1.5 ק״ג". */
export function qtyLabel(qty: number, unit: Unit): string {
  return formatAmount(qty, unit);
}

/** Count items (no unit) round up to a whole number; units keep one decimal. */
export function scaleQty(qty: number, unit: Unit, factor: number): number {
  const n = qty * factor;
  return unit === DEFAULT_UNIT ? Math.ceil(round2(n)) : Math.round(n * 10) / 10;
}

/** Multiply the amount of a typed line. A line without an amount stays as it is. */
export function scaleLine(text: string, from: number, to: number): string {
  const p = parseLine(text);
  return p.qty === null ? text : lineText({ ...p, qty: scaleQty(p.qty, p.unit, to / from) });
}

export type ScaleChange = { name: string; from: string; to: string };

/** What a change of guests does to the typed amounts (for the question). Lines without an amount are left out. */
export function scalePreview(lines: readonly string[], from: number, to: number): ScaleChange[] {
  return lines.flatMap((line) => {
    const p = parseLine(line);
    if (p.qty === null) return [];
    return [{ name: p.name, from: qtyLabel(p.qty, p.unit), to: qtyLabel(scaleQty(p.qty, p.unit, to / from), p.unit) }];
  });
}

const BASE: Record<Unit, { kind: string; mult: number }> = {
  "יח׳": { kind: "count", mult: 1 },
  "ק״ג": { kind: "mass", mult: 1000 },
  גרם: { kind: "mass", mult: 1 },
  ליטר: { kind: "volume", mult: 1000 },
  "מ״ל": { kind: "volume", mult: 1 },
};

/** Convert an amount between units of the same kind (ק״ג/גרם, ליטר/מ״ל). null when they do not match. */
export function convertQty(qty: number, from: Unit, to: Unit): number | null {
  if (BASE[from].kind !== BASE[to].kind) return null;
  return round2((qty * BASE[from].mult) / BASE[to].mult);
}

/** Add the amounts of the same ingredient from several dishes, in the unit of the first. Others that do not match are skipped. */
export function sumQty(parts: readonly { qty: number; unit: Unit }[]): { qty: number; unit: Unit } | null {
  if (parts.length === 0) return null;
  const unit = parts[0].unit;
  let total = 0;
  for (const p of parts) total += convertQty(p.qty, p.unit, unit) ?? 0;
  return { qty: round2(total), unit };
}

/** The amount on a shopping line: "×5" for items we count, "2 ק״ג" for a unit. */
export function buyLabel(qty: number, unit: Unit): string {
  return unit === DEFAULT_UNIT ? `×${formatAmount(qty, unit)}` : formatAmount(qty, unit);
}
