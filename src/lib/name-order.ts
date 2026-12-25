const collator = new Intl.Collator("he", { numeric: true });

/** Compare names the way people read them: "סופר 2" before "סופר 10". */
export function compareNames(a: string, b: string): number {
  return collator.compare(a, b);
}
