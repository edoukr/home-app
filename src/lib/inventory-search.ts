/** Hebrew niqqud and cantillation marks. */
const MARKS = /[֑-ׇ]/g;

/** Lower-case, no niqqud, no spaces or quotes: "חָלָב  3%" matches "חלב 3%" typed any way. */
export function normalizeSearch(text: string): string {
  return text.normalize("NFC").replace(MARKS, "").replace(/[\s"'״׳]/g, "").toLowerCase();
}

/** Whether `name` matches what was typed. An empty query matches everything. */
export function matchesSearch(name: string, query: string): boolean {
  const q = normalizeSearch(query);
  return q === "" || normalizeSearch(name).includes(q);
}

/** Whether two names are the same once normalized (niqqud, spaces, quotes, case). A prefix is not the same name. */
export function sameName(a: string, b: string): boolean {
  const x = normalizeSearch(a);
  return x !== "" && x === normalizeSearch(b);
}
