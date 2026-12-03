import type { Doc, ListOptions, Where } from "./types";

type Value = Where["value"];

function compare(a: Value, b: Value): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function matches(doc: Record<string, unknown>, w: Where): boolean {
  const v = doc[w.field] as Value | undefined;
  if (v === undefined) return false;
  const c = compare(v, w.value);
  switch (w.op) {
    case "==":
      return c === 0;
    case "<":
      return c < 0;
    case "<=":
      return c <= 0;
    case ">":
      return c > 0;
    case ">=":
      return c >= 0;
  }
}

function field(doc: Doc, name: string): Value {
  return (doc as Record<string, unknown>)[name] as Value;
}

/** Apply ListOptions to plain documents (used by the memory backend). */
export function applyQuery<T extends Doc>(docs: T[], options: ListOptions = {}): T[] {
  let out = docs.filter((d) => (options.where ?? []).every((w) => matches(d as Record<string, unknown>, w)));
  if (options.orderBy) {
    const { field: name, direction = "asc" } = options.orderBy;
    const sign = direction === "asc" ? 1 : -1;
    out = [...out].sort((a, b) => sign * compare(field(a, name), field(b, name)));
  }
  if (options.limit !== undefined) out = out.slice(0, options.limit);
  return out;
}
