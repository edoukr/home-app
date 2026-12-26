import { DEFAULT_UNIT, formatAmount, round2, type Unit } from "@/lib/units";

/** An ingredient line split into an optional amount and the name: "1 ק״ג עגבניות", "שמן ליטר". */
export type ParsedLine = {
  name: string;
  qty: number | null;
  unit: Unit;
  /** A cooking measure as typed ("כוסות", "כף"): the amount is for the recipe, not something to buy. */
  measure?: string;
};

/** Unit words as people type them, with no quotes or dots. */
const UNIT_WORDS: Record<string, Unit> = {
  קג: "ק״ג",
  קילו: "ק״ג",
  קילוגרם: "ק״ג",
  "קילו-גרם": "ק״ג",
  kg: "ק״ג",
  גרם: "גרם",
  גרמים: "גרם",
  גר: "גרם",
  ליטר: "ליטר",
  ליטרים: "ליטר",
  מל: "מ״ל",
  מיליליטר: "מ״ל",
  ml: "מ״ל",
};

/** Words for "one of": they count as יח׳ and are dropped from the name ("2 חבילות פסטה" -> פסטה ×2). */
const COUNT_WORDS = new Set([
  "יח", "יחידה", "יחידות", "חבילה", "חבילות", "חבילת", "קופסה", "קופסא", "קופסאות", "קופסת",
  "שקית", "שקיות", "בקבוק", "בקבוקים", "בקבוקי", "פחית", "פחיות", "צנצנת", "צנצנות", "מגש", "מגשים",
]);

/** Kitchen measures: nobody buys "2 cups". They stay out of the name and are kept apart from the count. */
const MEASURE_WORDS = new Set(["כוס", "כוסות", "כוסית", "כף", "כפות", "כפית", "כפיות", "קורט"]);

const NUMBER_WORDS: Record<string, number> = {
  חצי: 0.5, רבע: 0.25, אחד: 1, אחת: 1, שניים: 2, שתיים: 2, שני: 2, שתי: 2, זוג: 2,
  שלוש: 3, שלושה: 3, ארבע: 4, ארבעה: 4, חמש: 5, חמישה: 5, שש: 6, שישה: 6, שבע: 7, שבעה: 7,
  שמונה: 8, תשע: 9, תשעה: 9, עשר: 10, עשרה: 10, תריסר: 12,
};

/** Bigger numbers are part of a name or a code, not an amount (10 ליטר, 5000 גרם are fine). */
const MAX_QTY = 99_999;

const FRACTIONS: Record<string, string> = { "½": ".5", "¼": ".25", "¾": ".75" };

/** "1.5", "1,5", "½", "1½", "1/2", "2-3" (the larger), "x6", "6x", "×6". null when it is not a number. */
function readNumber(token: string): number | null {
  const t = token
    .replace(/^[x×*]|[x×*]$/gi, "")
    .replace(/(\d),(\d)/, "$1.$2")
    .replace(/[½¼¾]/, (f) => FRACTIONS[f]);
  let n: number;
  if (/^\d*\.\d+$|^\d+$/.test(t)) n = Number(t);
  else if (/^\d+\/\d+$/.test(t)) n = Number(t.split("/")[0]) / Number(t.split("/")[1]);
  else if (/^\d+(\.\d+)?-\d+(\.\d+)?$/.test(t)) n = Math.max(...t.split("-").map(Number));
  else return null;
  return n > 0 && n <= MAX_QTY ? round2(n) : null;
}

const bare = (word: string) => word.replace(/["'׳״.]/g, "").toLowerCase();
const unitOf = (word: string): Unit | undefined => UNIT_WORDS[bare(word)];
const isMeasure = (word: string) => MEASURE_WORDS.has(bare(word));
const isCountWord = (word: string) => COUNT_WORDS.has(bare(word)) || isMeasure(word);
const measureOf = (word: string): { measure?: string } => (isMeasure(word) ? { measure: bare(word) } : {});

type Amount = { qty: number; unit: Unit; used: number; measure?: string };

/**
 * An amount at the start of the words, read forwards: "1 ק״ג", "חצי קילו", "קילו וחצי",
 * "ליטר" (one), "2 חבילות", "שש". `used` is how many words it took.
 */
function amountAt(words: readonly string[]): Amount | null {
  const [a, b, c] = words;
  const num = readNumber(a) ?? NUMBER_WORDS[a] ?? null;
  const half = (w: string | undefined) => w === "וחצי";
  if (num !== null) {
    const unit = b === undefined ? undefined : unitOf(b);
    if (unit) return { qty: num + (half(c) ? 0.5 : 0), unit, used: half(c) ? 3 : 2 };
    if (b !== undefined && isCountWord(b)) return { qty: num, unit: DEFAULT_UNIT, used: 2, ...measureOf(b) };
    if (half(b)) return { qty: num + 0.5, unit: DEFAULT_UNIT, used: 2 };
    return { qty: num, unit: DEFAULT_UNIT, used: 1 };
  }
  const unit = unitOf(a);
  if (unit) return { qty: half(b) ? 1.5 : 1, unit, used: half(b) ? 2 : 1 };
  if (isCountWord(a)) return { qty: half(b) ? 1.5 : 1, unit: DEFAULT_UNIT, used: half(b) ? 2 : 1, ...measureOf(a) };
  return null;
}

/** The same, at the end of the words: "שמן ליטר", "ביצים 6", "קמח 500 גרם", "עגבניות קילו וחצי". */
function amountAtEnd(words: readonly string[]): Amount | null {
  for (let used = Math.min(3, words.length - 1); used >= 1; used--) {
    const tail = words.slice(words.length - used);
    const found = amountAt(tail);
    if (found && found.used === used) return found;
  }
  return null;
}

/**
 * Read an amount at the start or the end of a line, in the ways people write it:
 * "6 ביצים", "ביצים 6", "1 ק״ג עגבניות", "עגבניות 1 ק״ג", "ליטר שמן", "שמן ליטר",
 * "חצי קילו בשר", "1,5 ליטר חלב", "½ כוס", "2 חבילות פסטה", "שש ביצים".
 * A line with nothing else in it, or with no amount, is just a name.
 */
export function parseLine(text: string): ParsedLine {
  const clean = text.trim().replace(/\s+/g, " ");
  const words = clean.split(" ");
  const none: ParsedLine = { name: clean, qty: null, unit: DEFAULT_UNIT };
  if (words.length < 2) return none;
  // What is left must be a name, not more amount ("1 ק״ג" alone is not an ingredient).
  // A leading "של" ("2 כוסות של קמח") is dropped.
  const named = (all: readonly string[], found: Amount): ParsedLine | null => {
    const rest = all.length > 1 && all[0] === "של" ? all.slice(1) : all;
    return rest.length > 0 && !amountAt(rest) ? { name: rest.join(" "), qty: found.qty, unit: found.unit, ...(found.measure ? { measure: found.measure } : {}) } : null;
  };
  const front = amountAt(words);
  const back = amountAtEnd(words);
  return (
    (front && named(words.slice(front.used), front)) ??
    (back && named(words.slice(0, words.length - back.used), back)) ??
    none
  );
}

/** A plain number to type back in: no grouping, no float noise. */
function plain(n: number): string {
  return String(round2(n));
}

/** The line as it is typed: "6 ביצים", "1.5 ק״ג עגבניות". */
export function lineText(p: ParsedLine): string {
  if (p.qty === null) return p.name;
  const word = p.measure ?? (p.unit === DEFAULT_UNIT ? "" : p.unit);
  return `${plain(p.qty)} ${word ? `${word} ` : ""}${p.name}`;
}

/** The amount alone, for showing: "6", "1.5 ק״ג". */
export function qtyLabel(qty: number, unit: Unit, measure?: string): string {
  return measure ? `${plain(qty)} ${measure}` : formatAmount(qty, unit);
}

/** Round to what you can buy: count items up to whole, grams and ml to 10, kg and liters to 0.1. Never to zero. */
export function scaleQty(qty: number, unit: Unit, factor: number, measure?: string): number {
  const n = qty * factor;
  // A measure is not bought: round to quarters, never up to a whole cup.
  if (measure) return Math.max(0.25, Math.round(round2(n * 4)) / 4);
  if (unit === DEFAULT_UNIT) return Math.ceil(round2(n));
  const step = unit === "גרם" || unit === "מ״ל" ? 10 : 0.1;
  return Math.max(step, round2(Math.round(round2(n / step)) * step));
}

/** Multiply the amount of a typed line. A line without an amount stays as it is. */
export function scaleLine(text: string, from: number, to: number): string {
  const p = parseLine(text);
  return p.qty === null ? text : lineText({ ...p, qty: scaleQty(p.qty, p.unit, to / from, p.measure) });
}

export type ScaleChange = { name: string; from: string; to: string };

/** What a change of guests does to the typed amounts (for the question). Lines without an amount are left out. */
export function scalePreview(lines: readonly string[], from: number, to: number): ScaleChange[] {
  return lines.flatMap((line) => {
    const p = parseLine(line);
    if (p.qty === null) return [];
    return [{ name: p.name, from: qtyLabel(p.qty, p.unit, p.measure), to: qtyLabel(scaleQty(p.qty, p.unit, to / from, p.measure), p.unit, p.measure) }];
  });
}

export type ScaleGroup = { dish: string; changes: ScaleChange[] };

/** The scale question grouped by dish. Dishes with no typed amount are left out. */
export function scalePreviewByDish(
  dishes: readonly { name: string; ingredients: readonly string[] }[],
  from: number,
  to: number,
): ScaleGroup[] {
  return dishes
    .map((d) => ({ dish: d.name, changes: scalePreview(d.ingredients, from, to) }))
    .filter((g) => g.changes.length > 0);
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

/** The amount on a shopping line: "×5" for items we count, "2 ק״ג" for a unit. A single counted item has none. */
export function buyLabel(qty: number, unit: Unit): string {
  if (unit !== DEFAULT_UNIT) return formatAmount(qty, unit);
  return qty === 1 ? "" : `×${formatAmount(qty, unit)}`;
}
