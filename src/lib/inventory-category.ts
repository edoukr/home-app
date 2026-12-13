import type { Category } from "@/lib/inventory";

/** Hebrew keywords per category. First match wins, so specific words come before general ones. */
const KEYWORDS: readonly (readonly [Category, readonly string[]])[] = [
  ["חטיפים ומתוקים", ["חלבה", "שוקולד*", "עוגיות", "חטיף", "במבה", "ביסלי", "צ׳יפס", "צ'יפס", "סוכריות", "וופל", "גלידה", "חטיפי*", "שקד", "אגוז"]],
  ["רטבים וממרחים", ["סויה", "חרדל", "מיונז", "קטשופ", "ריבה", "טחינה", "חומוס", "רוטב", "פסטו", "סירופ", "דבש", "שוקולד השחר", "נוטלה", "ממרח", "סלסה"]],
  ["שימורים", ["שימורי*", "טונה", "רסק", "תירס", "זיתים*", "מלפפונים חמוצים", "חמוצים*", "פטריות שימור"]],
  ["אפייה", ["קמח", "אבקת אפייה", "אבקת אפיה", "סוכר", "שמרים", "וניל", "קקאו", "סודה לשתייה", "קורנפלור", "עמילן"]],
  ["שמנים וחומץ", ["שמן", "חומץ", "ספריי"]],
  ["תבלינים", ["מלח", "פלפל שחור", "פפריקה", "כמון", "קינמון", "כורכום", "אורגנו", "תבלין*", "פלפל חריף", "זעתר", "בהרט"]],
  ["קפה ותה", ["קפה", "נמס", "תה", "קפסולות*", "נענע יבשה"]],
  ["קפואים", ["קפוא*", "קפואה", "קפואים", "שניצל", "פיצה", "בצק עלים"]],
  ["מוצרי חלב וביצים", ["חלב", "גבינה", "גבינת", "ביצים", "ביצה", "יוגורט", "שמנת", "קוטג׳", "קוטג'", "חמאה", "לבן", "לבנה", "שוקו", "מעדן", "משקה סויה"]],
  ["לחם ומאפים", ["לחם", "לחמניות", "פיתה", "פיתות", "חלה", "בגט", "טורטייה", "עוגה", "בורקס", "קרואסון"]],
  ["בשר ודגים", ["עוף", "חזה", "שוקיים", "בשר", "סטייק", "טחון", "נקניק*", "נקניקיות", "סלמון", "דג", "דגים*", "הודו"]],
  ["פירות וירקות", ["עגבני*", "מלפפון*", "בצל", "שום", "גזר", "תפוח*", "בננה", "בננות", "לימון*", "תפוז*", "חסה", "פלפל", "תפוחי אדמה", "בטטה", "אבוקדו*", "ירק", "פרי", "פירות*", "ירקות*", "עשבי תיבול", "פטרוזיליה", "כוסברה*", "קישוא*", "חציל*", "ענבים", "אבטיח", "מלון"]],
  ["יבשים (אורז, פסטה, קטניות)", ["אורז", "פסטה", "ספגטי*", "עדשים", "חומוס יבש", "שעועית", "קוסקוס", "בורגול", "קטניות", "פתיתים", "קינואה", "אטריות*", "שיבולת שועל", "דגני בוקר", "קורנפלקס", "גרגירי חומוס"]],
  ["משקאות", ["מים", "מיץ", "קולה", "סודה", "שתייה", "משקה", "ספרייט", "פאנטה", "נביעות"]],
  ["אלכוהול", ["יין", "בירה", "וודקה", "ויסקי", "ערק", "ג׳ין", "ג'ין", "רום", "טקילה"]],
  ["ניקיון", ["סבון כלים", "אקונומיקה", "מרכך", "אבקת כביסה", "נוזל כביסה", "נייר טואלט", "מגבונים", "שקיות*", "ניקוי", "ספוג", "מטליות", "נוזל רצפה", "כלים", "כביסה", "נייר סופג", "אלומיניום", "נייר אפייה", "נייר כסף"]],
  ["היגיינה", ["שמפו", "משחת שיניים", "מברשת שיניים", "דאודורנט", "סבון גוף", "סבון ידיים", "תחבושות*", "טמפונים*", "קרם", "מכונת גילוח", "גילוח", "חיתולים*", "מקלות אוזניים", "מרכך שיער", "ג׳ל רחצה", "ג'ל רחצה"]],
];

/** Strip a one-letter Hebrew prefix (ה, ו, ל, ב, מ, כ, ש): "החלב" -> "חלב". */
function bare(token: string): string {
  return token.length > 3 && "הולבמכש".includes(token[0]) ? token.slice(1) : token;
}

/** "בצלים" -> "בצל", "עגבניות" -> "עגבני". Other words stay as they are. */
function singular(token: string): string {
  return token.length >= 5 && /(ים|ות)$/.test(token) ? token.slice(0, -2) : token;
}

const FINAL_LETTERS: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };

/** Write final letters as plain ones, so a word still matches after a suffix is added. */
function plain(text: string): string {
  return text.replace(/[ךםןףץ]/g, (c) => FINAL_LETTERS[c]);
}

/**
 * Guess a category from an item name. undefined when no keyword matches.
 * A keyword with a space matches as a phrase, one ending in "*" as the start of a word,
 * any other as a whole word. Phrases are tried first, so "סבון כלים" beats "סבון".
 */
export function guessCategory(name: string): Category | undefined {
  const text = name.trim().replace(/\s+/g, " ");
  const first = text.split(" ")[0];
  // Phrases first, then the first word alone (so "יין לבן" is wine, not dairy), then any word.
  return guessFrom(text, text, true) ?? guessFrom(text, first, false) ?? guessFrom(text, text, false);
}

function guessFrom(text: string, scope: string, phrases: boolean): Category | undefined {
  // Each word, without its prefix letter, and without a plural ending (ים/ות).
  // Final letters are written as plain ones, so "לימון" matches "לימונים".
  const tokens = scope
    .split(" ")
    .flatMap((t) => [t, bare(t)])
    .flatMap((t) => [t, singular(t)])
    .map(plain);
  const matches = (w: string) =>
    w.includes(" ")
      ? text.includes(w)
      : w.endsWith("*")
        ? tokens.some((t) => t.startsWith(plain(w.slice(0, -1))))
        : tokens.includes(plain(w));
  for (const [category, words] of KEYWORDS) {
    if (words.some((w) => w.includes(" ") === phrases && matches(w))) return category;
  }
  return undefined;
}
