// Telegram webhook for owner decisions (see .github/scripts/build-queue.mjs).
// A ✅ / ❌ tap or a reply arrives here: we answer the tap at once, so the button
// doesn't spin, and start build-queue.yml with the update. The queue does the
// GitHub side (label, close, comment) and checks the chat is the owner's.

type Env = Record<string, string | undefined>;
type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export const REPO = "edoukr/home-app";
export const QUEUE_WORKFLOW = "build-queue.yml";

/** Header Telegram sends with every webhook call (set with setWebhook secret_token). */
export const SECRET_HEADER = "x-telegram-bot-api-secret-token";

/**
 * The webhook secret, derived from the bot token so there is no extra secret to keep.
 * scripts/setup-telegram-webhook.ps1 computes the same value.
 */
export async function webhookSecret(botToken: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`webhook:${botToken}`)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const set = (v: string | undefined) => {
  const s = (v ?? "").trim();
  return s && s !== "unset" ? s : "";
};

type Update = {
  update_id?: number;
  callback_query?: { id?: string; data?: string; message?: { message_id?: number; chat?: { id?: number } } };
  message?: { message_id?: number; text?: string; chat?: { id?: number }; reply_to_message?: { text?: string } };
};

/** Only what the queue needs: a button tap, or a text reply to one of our messages. Else null. */
export function slimUpdate(raw: unknown): Update | null {
  const u = (raw ?? {}) as Update;
  const cb = u.callback_query;
  if (cb?.id && /^(ok|no):\d+$/.test(cb.data ?? "")) {
    return {
      update_id: u.update_id,
      callback_query: {
        id: cb.id,
        data: cb.data,
        message: { message_id: cb.message?.message_id, chat: { id: cb.message?.chat?.id } },
      },
    };
  }
  const m = u.message;
  if (m?.text && /\/issues\/\d+/.test(m.reply_to_message?.text ?? "")) {
    return {
      update_id: u.update_id,
      message: {
        message_id: m.message_id,
        text: m.text.slice(0, 4000),
        chat: { id: m.chat?.id },
        reply_to_message: { text: m.reply_to_message?.text },
      },
    };
  }
  return null;
}

const TAP_TEXT: Record<string, string> = { ok: "✅ התקבל, נכנס לתור", no: "❌ התקבל, נסגר" };

/** Handle one webhook call. Returns the HTTP status for Telegram (non-2xx makes it retry). */
export async function handleTelegramWebhook(
  raw: unknown,
  secretHeader: string | null,
  env: Env = process.env,
  fetchFn: FetchFn = fetch,
): Promise<number> {
  const bot = set(env.TELEGRAM_BOT_TOKEN);
  if (!bot) return 503;
  if (secretHeader !== (await webhookSecret(bot))) return 401;

  const update = slimUpdate(raw);
  if (!update) return 200;

  const tgBase = env.TELEGRAM_API_BASE || "https://api.telegram.org";
  const cb = update.callback_query;
  if (cb) {
    // Best effort: the tap stops spinning even if GitHub is slow.
    await fetchFn(`${tgBase}/bot${bot}/answerCallbackQuery`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ callback_query_id: cb.id, text: TAP_TEXT[cb.data!.slice(0, 2)] }),
    }).catch(() => undefined);
  }

  const gh = set(env.GITHUB_DISPATCH_TOKEN);
  if (!gh) return 503;
  const base = env.GITHUB_API_BASE || "https://api.github.com";
  try {
    const res = await fetchFn(`${base}/repos/${REPO}/actions/workflows/${QUEUE_WORKFLOW}/dispatches`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${gh}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "home-app",
      },
      body: JSON.stringify({ ref: "main", inputs: { update: JSON.stringify(update) } }),
    });
    return res.ok ? 200 : 502;
  } catch {
    return 502;
  }
}
