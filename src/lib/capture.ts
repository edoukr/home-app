import type { Db } from "@/lib/db";
import { addExpense, CATEGORIES, MAX_NOTE_LENGTH, parseAmountToAgorot, type Category } from "@/lib/expenses";
import type { MediaModel } from "@/lib/gemini";
import type { FetchFn } from "@/lib/ha";
import type { SmartHomeView } from "@/lib/smart-home";
import { homePrompt, parseHome, runHome, type HomeReply } from "@/lib/voice-home";
import { MAX_NAME_LENGTH } from "@/lib/inventory";
import { addToShopping } from "@/lib/shopping";

/** What we understood from one recording. Amounts are shekels typed as text ("40", "12.5"), so the user can fix them. */
export type CaptureExpense = { amount: string; category: string; note: string };
export type Capture = { items: string[]; expenses: CaptureExpense[] };

export const MAX_ITEMS = 20;
export const MAX_EXPENSES = 10;
/** About 5 minutes of phone audio. Longer is not a "say it" any more. */
export const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
export const FALLBACK_CATEGORY: Category = "אחר";

export const CAPTURE_ERRORS = {
  empty: "לא הבנתי כלום. אפשר לנסות שוב?",
  tooBig: "ההקלטה ארוכה מדי",
  type: "סוג הקובץ לא נתמך",
  failed: "לא הצלחתי להבין את ההקלטה. אפשר לנסות שוב?",
  login: "צריך להתחבר מחדש",
} as const;

/** What the model is told. The answer is JSON only. */
export const CAPTURE_PROMPT = `You listen to a short Hebrew voice note from a person in Israel who runs a home with a partner.
Pull out two kinds of things. One sentence can hold several.
1. "items": things to buy that ran out or are needed ("נגמר החלב", "צריך לקנות לחם ושתי חבילות פסטה"). Short names only, in Hebrew, one thing per entry. Keep a number or unit in the name when said ("חלב 2", "קמח 2 ק״ג").
2. "expenses": money the person paid ("שילמתי 40 בשוק", "קניתי נעליים ב-250 שקל", "חצי אלף על הדלק" = 500). Each has "amount" (a number in shekels, no currency sign; "חצי" is 0.5, "ארבעים וחמש" is 45, "שלושים וחמש וחצי" is 35.5), "category" (exactly one of: ${CATEGORIES.join(", ")}), and "note" (what and where, in a few Hebrew words; include cash or card if said).
Do not invent anything that was not said. If there are no items or no expenses, use an empty list.
Answer as JSON only: {"items": ["..."], "expenses": [{"amount": 40, "category": "מכולת", "note": "שוק, מזומן"}]}`;

const CURRENCY = /(?:₪|ש"ח|ש״ח|שח|ש'ח|שקלים|שקל|nis|ils)/gi;

/** An amount the model wrote ("40", 40, "12,5", "₪40", "40 שקל") as shekels text, or "" when it is not a usable amount. */
export function amountText(value: unknown): string {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.replace(CURRENCY, "").trim() : "";
  const agorot = parseAmountToAgorot(raw);
  if (agorot === undefined) return "";
  const shekels = agorot / 100;
  return Number.isInteger(shekels) ? String(shekels) : shekels.toFixed(2).replace(/0$/, "");
}

const clean = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max).trim() : "");

/** Make the model's answer safe: right types, known categories, no empty lines, no duplicates, sane counts. */
export function parseCapture(raw: unknown): Capture {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const items: string[] = [];
  for (const v of Array.isArray(obj.items) ? obj.items : []) {
    const name = clean(v, MAX_NAME_LENGTH);
    if (name && !items.some((i) => i.toLowerCase() === name.toLowerCase())) items.push(name);
  }
  const expenses: CaptureExpense[] = [];
  for (const v of Array.isArray(obj.expenses) ? obj.expenses : []) {
    const e = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
    const amount = amountText(e.amount);
    if (!amount) continue;
    const category = clean(e.category, 40);
    expenses.push({ amount, category: (CATEGORIES as readonly string[]).includes(category) ? category : FALLBACK_CATEGORY, note: clean(e.note, MAX_NOTE_LENGTH) });
  }
  return { items: items.slice(0, MAX_ITEMS), expenses: expenses.slice(0, MAX_EXPENSES) };
}

export const isEmptyCapture = (c: Capture): boolean => c.items.length === 0 && c.expenses.length === 0;

const AUDIO_TYPES = ["audio/webm", "audio/mp4", "audio/ogg", "audio/mpeg", "audio/wav", "audio/aac", "audio/x-m4a", "audio/m4a", "audio/x-wav", "audio/flac"];

/** "audio/webm;codecs=opus" -> "audio/webm". undefined for anything that is not audio we accept. */
export function audioType(header: string | null | undefined): string | undefined {
  const type = (header ?? "").split(";")[0].trim().toLowerCase();
  return AUDIO_TYPES.includes(type) ? type : undefined;
}

/** What the panel gets: lines to confirm, and the house part, already done (with its undo). */
export type CaptureBody = Capture & { home?: HomeReply };
export type CaptureReply = { status: number; body: { error: string } | CaptureBody };

/** The house as it is now, when Home Assistant answers: the model may then also run commands. */
export type House = { view: SmartHomeView; env?: Record<string, string | undefined>; fetchFn?: FetchFn };

/**
 * Recording in, what we understood out. Shopping items and expenses are not saved here
 * (the person confirms them). Smart-home commands run at once, like a voice assistant.
 */
export async function understandAudio(
  model: MediaModel,
  bytes: ArrayBuffer,
  contentType: string | null | undefined,
  house?: House,
): Promise<CaptureReply> {
  const type = audioType(contentType);
  if (!type) return { status: 415, body: { error: CAPTURE_ERRORS.type } };
  if (bytes.byteLength > MAX_AUDIO_BYTES) return { status: 413, body: { error: CAPTURE_ERRORS.tooBig } };
  if (bytes.byteLength === 0) return { status: 200, body: { error: CAPTURE_ERRORS.empty } };
  let answer: unknown;
  try {
    const prompt = house ? CAPTURE_PROMPT + homePrompt(house.view) : CAPTURE_PROMPT;
    answer = await model(prompt, type, Buffer.from(bytes).toString("base64"));
  } catch (e) {
    console.error("capture: model call failed", e instanceof Error ? e.message : String(e));
    return { status: 502, body: { error: CAPTURE_ERRORS.failed } };
  }
  const capture = parseCapture(answer);
  const commands = house ? parseHome(answer, house.view) : [];
  if (isEmptyCapture(capture) && commands.length === 0) return { status: 200, body: { error: CAPTURE_ERRORS.empty } };
  if (commands.length === 0) return { status: 200, body: capture };
  const home = await runHome(house!.view, commands, house!.env, house!.fetchFn);
  return { status: 200, body: { ...capture, home } };
}

export type SaveResult = { ok: true; items: number; expenses: number } | { ok: false; error: string };

/** Save what the person confirmed. Items go on the shopping list, expenses are paid by the person who spoke. */
export async function saveCapture(db: Db, input: unknown, email: string, name: string, now: Date = new Date()): Promise<SaveResult> {
  const capture = parseCapture(input);
  if (isEmptyCapture(capture)) return { ok: false, error: CAPTURE_ERRORS.empty };
  let items = 0;
  let expenses = 0;
  // parseCapture made every line valid, so these saves do not fail.
  for (const item of capture.items) items += Number((await addToShopping(db, item, name, now, email)).ok);
  for (const e of capture.expenses) expenses += Number((await addExpense(db, email, e, now)).ok);
  return { ok: true, items, expenses };
}

/** "נשמר: 2 לרשימת הקניות, הוצאה אחת". */
export function savedText(r: { items: number; expenses: number }): string {
  const parts = [
    r.items > 0 && (r.items === 1 ? "פריט אחד ברשימת הקניות" : `${r.items} פריטים ברשימת הקניות`),
    r.expenses > 0 && (r.expenses === 1 ? "הוצאה אחת" : `${r.expenses} הוצאות`),
  ].filter(Boolean);
  return `נשמר: ${parts.join(" ו")}`;
}
