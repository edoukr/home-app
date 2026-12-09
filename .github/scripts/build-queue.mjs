// Build queue: keeps agent issues moving without the owner labelling each one.
// - Bugs (`qa`) and tech proposals (`dev`): the next one goes to the dev agent,
//   highest severity first, one at a time so PRs don't step on each other.
// - Product/design decisions (`ux`, `design`, `question`, `ready`): a Telegram
//   message per issue with ✅ / ❌ buttons. The owner answers there: ✅ queues it
//   (label `approved`), ❌ closes it, a reply to the message becomes an issue comment.
//   Answers come from the app's Telegram webhook (/api/telegram), which starts this
//   workflow with the update as an input. Without a webhook, getUpdates on each run.
// - A build stuck for 4 hours: one Telegram alert.
// Pure logic is exported for tests; main() talks to gh and Telegram.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const STUCK_MS = 4 * 60 * 60 * 1000;
const SEVERITY = { high: 0, medium: 1, low: 2 };

const names = (issue) => issue.labels.map((l) => l.name);
const has = (issue, ...want) => names(issue).some((n) => want.includes(n));

export function severity(body) {
  const m = /^Severity:\s*(high|medium|low)/im.exec(body ?? "");
  return m ? SEVERITY[m[1].toLowerCase()] : 3;
}

const isRunLog = (issue) => /^QA run /.test(issue.title);

// Only issues the owner or our agents opened. Labels already need write access;
// this keeps a stranger's issue out even if it gets one by mistake.
export const TRUSTED = ["app/claude", "claude", "edoukr"];
const trusted = (issue) => TRUSTED.includes(issue.author?.login);

/** Next issue to build, or null. Owner-approved first, then bugs by severity. */
export function nextToBuild(issues) {
  const ready = issues.filter(
    (i) =>
      trusted(i) &&
      !has(i, "agent:build", "needs-human", "wontfix") &&
      !isRunLog(i) &&
      (has(i, "approved") || (has(i, "qa", "dev") && !has(i, "question", "ux", "design", "ready"))),
  );
  const rank = (i) => (has(i, "approved") ? -1 : severity(i.body));
  ready.sort((a, b) => rank(a) - rank(b) || a.number - b.number);
  return ready[0] ?? null;
}

/** Decisions the owner hasn't been asked about yet. */
export function toAsk(issues) {
  return issues
    .filter(
      (i) =>
        trusted(i) &&
        has(i, "ux", "design", "question", "ready") &&
        !has(i, "asked", "approved", "agent:build") &&
        !isRunLog(i),
    )
    .sort((a, b) => a.number - b.number);
}

/** One-line Hebrew question: the body's `שאלה:` line if there is one, else the title. */
export function question(issue) {
  const m = /^שאלה:\s*(.+)$/m.exec(issue.body ?? "");
  return (m ? m[1] : issue.title).trim();
}

/** Telegram sendMessage params for one decision. */
export function askMessage(issue, chatId) {
  return {
    chat_id: chatId,
    text: `🙋 צריך החלטה שלך:\n${question(issue)}\n${issue.url}\n\nאפשר גם להשיב להודעה עם הערה.`,
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [
          { text: "✅ לבנות", callback_data: `ok:${issue.number}` },
          { text: "❌ לא צריך", callback_data: `no:${issue.number}` },
        ],
      ],
    },
  };
}

/**
 * Owner answers from Telegram updates. Only the owner's chat counts.
 * Returns [{ kind: "ok" | "no" | "note", issue, chatId, messageId, text?, callbackId? }].
 */
export function answers(updates, chatId) {
  const out = [];
  for (const u of updates) {
    const cb = u.callback_query;
    if (cb) {
      const m = /^(ok|no):(\d+)$/.exec(cb.data ?? "");
      if (m && String(cb.message?.chat?.id) === String(chatId)) {
        out.push({
          kind: m[1],
          issue: Number(m[2]),
          chatId: cb.message.chat.id,
          messageId: cb.message.message_id,
          callbackId: cb.id,
        });
      }
      continue;
    }
    const msg = u.message;
    const to = msg?.reply_to_message;
    const n = /\/issues\/(\d+)/.exec(to?.text ?? "");
    if (n && msg.text && String(msg.chat?.id) === String(chatId)) {
      out.push({ kind: "note", issue: Number(n[1]), chatId: msg.chat.id, messageId: msg.message_id, text: msg.text });
    }
  }
  return out;
}

/** Builds labelled long ago with no PR and no running dev job. */
export function stuck(issues, openPrBodies, devRunning, now) {
  if (devRunning) return [];
  return issues.filter(
    (i) =>
      has(i, "agent:build") &&
      !has(i, "notified") &&
      now - Date.parse(i.updatedAt) > STUCK_MS &&
      !openPrBodies.some((b) => new RegExp(`#${i.number}(?!\\d)`).test(b)),
  );
}

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" });
const json = (...args) => JSON.parse(gh(...args));

async function tg(method, params) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(params),
  });
  const body = await res.json();
  if (!body.ok) console.log(`telegram ${method}: ${body.description}`);
  return body.result ?? null;
}

const REPLY = {
  ok: "✅ אושר. נכנס לתור הבנייה.",
  no: "❌ נסגר. לא נבנה.",
  note: "📝 נשמר כהערה ב-issue. כדי לבנות, ללחוץ ✅ בהודעה.",
};

async function handleAnswers(updates, chatId, dry, fromWebhook) {
  for (const a of answers(updates, chatId)) {
    console.log(`answer: ${a.kind} #${a.issue}`);
    if (dry) continue;
    const n = String(a.issue);
    if (a.kind === "ok") {
      gh("issue", "edit", n, "--add-label", "approved");
      gh("issue", "comment", n, "--body", "Approved by Edo on Telegram.");
    } else if (a.kind === "no") {
      gh("issue", "close", n, "--reason", "not planned", "--comment", "Declined by Edo on Telegram.");
    } else {
      gh("issue", "comment", n, "--body", `Edo on Telegram:\n\n> ${a.text.replace(/\n/g, "\n> ")}`);
    }
    if (a.callbackId) {
      // The webhook already answered the tap.
      if (!fromWebhook) await tg("answerCallbackQuery", { callback_query_id: a.callbackId });
      await tg("editMessageReplyMarkup", { chat_id: a.chatId, message_id: a.messageId, reply_markup: { inline_keyboard: [] } });
    }
    await tg("sendMessage", { chat_id: a.chatId, text: `#${n}: ${REPLY[a.kind]}`, reply_to_message_id: a.messageId });
  }
}

/** One update from the webhook (workflow_dispatch input), or null. */
export function webhookUpdate(input) {
  if (!input) return null;
  try {
    const u = JSON.parse(input);
    return u && typeof u === "object" ? u : null;
  } catch {
    return null;
  }
}

async function readAnswers(chatId, dry) {
  // With a webhook set, getUpdates is refused: the webhook brings the answers instead.
  if ((await tg("getWebhookInfo", {}))?.url) return;
  const updates = (await tg("getUpdates", { timeout: 0, allowed_updates: ["message", "callback_query"] })) ?? [];
  if (!updates.length) return;
  await handleAnswers(updates, chatId, dry, false);
  // Confirm everything read so far, so the next run doesn't see it again.
  if (!dry) await tg("getUpdates", { offset: Math.max(...updates.map((u) => u.update_id)) + 1, timeout: 0 });
}

async function main() {
  const dry = process.argv.includes("--dry-run");
  const chatId = process.env.TELEGRAM_CHAT_ID;

  const update = webhookUpdate(process.env.TELEGRAM_UPDATE);
  if (update) {
    // An answer from the webhook: apply it, then start a normal queue run (its own
    // concurrency group, so a second tap can't replace this one while it waits).
    await handleAnswers([update], chatId, dry, true);
    if (!dry) gh("workflow", "run", "build-queue.yml");
    return;
  }
  await readAnswers(chatId, dry);

  const issues = json("issue", "list", "--state", "open", "--limit", "200",
    "--json", "number,title,body,labels,url,updatedAt,author");
  const runs = json("run", "list", "--workflow", "claude.yml", "--limit", "20", "--json", "status");
  const devRunning = runs.some((r) => r.status !== "completed");
  const prs = json("pr", "list", "--state", "open", "--json", "number,body,statusCheckRollup");
  const ciPending = prs.some((p) =>
    (p.statusCheckRollup ?? []).some((c) => c.status && c.status !== "COMPLETED"));

  for (const i of toAsk(issues)) {
    console.log(`ask: ${i.number}`);
    if (dry || !chatId) continue;
    if (await tg("sendMessage", askMessage(i, chatId))) gh("issue", "edit", String(i.number), "--add-label", "asked");
  }

  for (const i of stuck(issues, prs.map((p) => p.body ?? ""), devRunning, Date.now())) {
    console.log(`stuck: ${i.number}`);
    if (dry) continue;
    await tg("sendMessage", { chat_id: chatId, text: `⚠️ בנייה נתקעה (4 שעות בלי PR): ${i.title}\n${i.url}` });
    gh("issue", "edit", String(i.number), "--add-label", "notified");
  }

  if (devRunning || ciPending) return console.log(`busy: dev=${devRunning} ci=${ciPending}`);
  const next = nextToBuild(issues);
  if (!next) return console.log("queue empty");
  console.log(`build: ${next.number} ${next.title}`);
  if (!dry) {
    // Start first: if the dispatch fails, the issue stays in the queue.
    gh("workflow", "run", "claude.yml", "-f", `issue=${next.number}`);
    gh("issue", "edit", String(next.number), "--add-label", "agent:build");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
