import type { Db } from "@/lib/db";
import { todayIso } from "@/lib/expenses";
import { loadFirstNames } from "@/lib/users";

type Env = Record<string, string | undefined>;
type FetchFn = typeof fetch;

export const MAX_TEXT = 2000;
export const MAX_TITLE = 70;
export const DAILY_LIMIT = 20;
export const REPO = "edoukr/home-app";
const LIMITS = "feedback-limits";

export const FEEDBACK_ERRORS = {
  empty: "כתבו כמה מילים",
  tooLong: `עד ${MAX_TEXT} תווים`,
  limit: "שלחתם הרבה משוב להיום, נסו שוב מחר",
  failed: "השליחה לא הצליחה, נסו שוב",
} as const;

export type FeedbackResult = { ok: true; url: string } | { ok: false; error: string };

/** The token is a placeholder ("unset") until the owner adds the real one. */
export function feedbackEnabled(env: Env = process.env): boolean {
  const token = (env.GITHUB_FEEDBACK_TOKEN ?? "").trim();
  return token !== "" && token !== "unset";
}

/** First line of the text, cut to MAX_TITLE characters. */
export function feedbackTitle(text: string): string {
  const line = text.trim().split(/\r?\n/)[0].trim();
  const chars = Array.from(line);
  return chars.length <= MAX_TITLE ? line : `${chars.slice(0, MAX_TITLE - 1).join("").trimEnd()}…`;
}

/** Only an in-app path is kept; anything else is shown as "/". */
export function cleanPath(path: string): string {
  return /^\/[\w\-./%[\]]{0,200}$/.test(path) ? path : "/";
}

export function feedbackBody(text: string, who: string, path: string, version: string): string {
  return [text.trim(), "", "---", `שולח/ת: ${who}`, `מסך: \`${cleanPath(path)}\``, `גרסה: \`${version}\``].join("\n");
}

/** Count one more send for this person today. False when the daily limit is used up. */
async function takeSlot(db: Db, email: string, now: Date): Promise<boolean> {
  const repo = db.repo<{ id: string; count: number }>(LIMITS);
  const id = `${email}_${todayIso(now)}`;
  if (!(await repo.get(id))) await repo.set(id, { count: 0 });
  let taken = false;
  await repo.mutate(id, (doc) => {
    taken = doc.count < DAILY_LIMIT;
    return taken ? { count: doc.count + 1 } : undefined;
  });
  return taken;
}

export type FeedbackInput = { text: string; path: string };

/** Validate, rate limit, and open a GitHub issue labeled `feedback`. */
export async function submitFeedback(
  db: Db,
  email: string,
  input: FeedbackInput,
  env: Env = process.env,
  fetchFn: FetchFn = fetch,
  now: Date = new Date(),
): Promise<FeedbackResult> {
  const text = input.text.trim();
  if (!text) return { ok: false, error: FEEDBACK_ERRORS.empty };
  if (text.length > MAX_TEXT) return { ok: false, error: FEEDBACK_ERRORS.tooLong };
  if (!feedbackEnabled(env)) return { ok: false, error: FEEDBACK_ERRORS.failed };
  if (!(await takeSlot(db, email, now))) return { ok: false, error: FEEDBACK_ERRORS.limit };

  const who = (await loadFirstNames(db, [email]))[email];
  const base = env.GITHUB_API_BASE || "https://api.github.com";
  try {
    const res = await fetchFn(`${base}/repos/${REPO}/issues`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.GITHUB_FEEDBACK_TOKEN}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "home-app",
      },
      body: JSON.stringify({
        title: feedbackTitle(text),
        body: feedbackBody(text, who, input.path, env.APP_VERSION || "dev"),
        labels: ["feedback"],
      }),
    });
    if (!res.ok) return { ok: false, error: FEEDBACK_ERRORS.failed };
    const issue = (await res.json()) as { html_url?: string };
    return { ok: true, url: issue.html_url ?? "" };
  } catch {
    return { ok: false, error: FEEDBACK_ERRORS.failed };
  }
}
