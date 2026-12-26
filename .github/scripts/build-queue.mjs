// Build queue: keeps agent issues moving without the owner labelling each one.
// - Bugs (`qa`): the next one goes to the dev agent, highest severity first, one at
//   a time so PRs don't step on each other.
// - Everything else (`proposal`, `ux`, `design`, `dev`, `question`, `ready`) waits for
//   the owner (PRODUCT.md: "How the product changes"). Nothing is asked per issue on
//   Telegram any more: proposals reach him at most once a day, as one decision deck.
//   An approved one (label `approved`) is built before bugs.
// - Deck picks come from the app (/settings/decisions) as a dispatch input: an option
//   adds `approved` and records the option, an answer in words adds `approved` and
//   records Edo's words, "no" closes, "later" changes nothing.
// - Old Telegram ✅ / ❌ answers still work: ✅ adds `approved`, ❌ closes, a reply
//   becomes an issue comment. They come from the app's webhook (/api/telegram).
// - A build stuck for 4 hours: one Telegram alert.
// - A dev PR whose checks failed gets one more dev run on that PR (label `retried`)
//   before the next issue starts (owner decision 2026-12-26). Only PRs from the last
//   3 days: older red PRs are closed and their issues go back to the queue.
// Pure logic is exported for tests; main() talks to gh and Telegram.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const STUCK_MS = 4 * 60 * 60 * 1000;
const SEVERITY = { high: 0, medium: 1, low: 2 };

/** Labels that mean "not a plain bug": the owner decides first. */
export const WAITS_FOR_OWNER = ["proposal", "ux", "design", "dev", "question", "ready"];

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
      (has(i, "approved") || (has(i, "qa") && !has(i, ...WAITS_FOR_OWNER))),
  );
  const rank = (i) => (has(i, "approved") ? -1 : severity(i.body));
  ready.sort((a, b) => rank(a) - rank(b) || a.number - b.number);
  return ready[0] ?? null;
}

/**
 * Decisions waiting for the owner's daily deck (not yet decided). `asked` (the old
 * per-issue Telegram question) no longer counts as decided: those never got an answer.
 * `needs-work` is a proposal the deck agent sent back.
 */
export function toAsk(issues) {
  return issues
    .filter(
      (i) =>
        trusted(i) &&
        has(i, ...WAITS_FOR_OWNER) &&
        !has(i, "approved", "agent:build", "needs-work") &&
        !isRunLog(i),
    )
    .sort((a, b) => a.number - b.number);
}

/**
 * A pick from the deck page (workflow_dispatch input), or null.
 * { issue, pick: "option" | "text" | "no" | "later", option?: "B. text", text?: "Edo's words", rule?: n, deck: "YYYY-MM-DD" }
 */
export function deckDecision(input) {
  let d;
  try {
    d = JSON.parse(input ?? "");
  } catch {
    return null;
  }
  if (!d || !Number.isInteger(d.issue) || d.issue <= 0) return null;
  if (!["option", "text", "no", "later"].includes(d.pick)) return null;
  if (d.pick === "option" && !(typeof d.option === "string" && d.option.trim())) return null;
  if (d.pick === "text" && !(typeof d.text === "string" && d.text.trim())) return null;
  return {
    issue: d.issue,
    pick: d.pick,
    option: d.pick === "option" ? d.option.trim().slice(0, 500) : undefined,
    text: d.pick === "text" ? d.text.trim().slice(0, 1000) : undefined,
    rule: Number.isInteger(d.rule) && d.rule > 0 ? d.rule : undefined,
    deck: /^\d{4}-\d{2}-\d{2}$/.test(d.deck ?? "") ? d.deck : "",
  };
}

/**
 * Can a deck pick still change this issue? Until its build starts: a proposal of ours,
 * open or closed by a deck "no" (not planned), and no `agent:build` yet.
 */
export function canDecide(issue) {
  const open = issue.state === undefined || issue.state === "OPEN";
  return (
    trusted(issue) &&
    has(issue, ...WAITS_FOR_OWNER) &&
    !has(issue, "agent:build") &&
    !isRunLog(issue) &&
    (open || issue.stateReason === "NOT_PLANNED")
  );
}

/** The issue comment for a deck pick. `again`: it replaces an earlier pick. */
export function decisionComment(d, again = false) {
  const when = d.deck ? ` (${d.deck})` : "";
  const changed = again ? " This replaces the earlier pick." : "";
  if (d.pick === "no") return `Declined in the decision deck${when}. Don't propose it again.${changed}`;
  if (d.pick === "later") return `Moved back in the decision deck${when}: Edo decides in a later deck.${changed}`;
  if (d.pick === "text") {
    const lines = [
      `Edo answered in his own words in the decision deck${when}, instead of picking an option:${changed}`,
      "",
      `> ${d.text.replace(/\n/g, "\n> ")}`,
      "",
      "This is his decision: build what he wrote (it may pick, change or combine the options). Record it in `PRODUCT.md` in the same PR.",
      "If it is a question, or not clear enough to build, don't guess: answer in a comment, update the deck part to match, and remove `approved` so it goes back to the next deck.",
    ];
    if (d.rule) lines.push(`This proposal changes rule ${d.rule} in \`PRODUCT.md\`: if his answer keeps the change, update the rule in the same PR.`);
    return lines.join("\n");
  }
  const lines = [
    `Chosen in the decision deck${when}:${changed}`,
    "",
    `> ${d.option.replace(/\n/g, "\n> ")}`,
    "",
    "Build this option. Record the decision in `PRODUCT.md` in the same PR.",
  ];
  if (d.rule) lines.push(`This changes rule ${d.rule} in \`PRODUCT.md\`: update the rule in the same PR.`);
  return lines.join("\n");
}

/**
 * The gh commands for a pick on this issue, or null when it can't change any more.
 * An option approves (reopening a "no"); "no" closes (dropping an approval); "later"
 * undoes either, and changes nothing on an issue nobody decided yet.
 */
export function decisionSteps(d, issue) {
  if (!canDecide(issue)) return null;
  const n = String(d.issue);
  const approved = has(issue, "approved");
  const closed = issue.state === "CLOSED";
  const again = approved || closed;
  const comment = decisionComment(d, again);
  const steps = [];
  if (d.pick === "option" || d.pick === "text") {
    if (closed) steps.push(["issue", "reopen", n]);
    steps.push(["issue", "edit", n, "--add-label", "approved"], ["issue", "comment", n, "--body", comment]);
  } else if (d.pick === "no") {
    if (approved) steps.push(["issue", "edit", n, "--remove-label", "approved"]);
    steps.push(closed ? ["issue", "comment", n, "--body", comment] : ["issue", "close", n, "--reason", "not planned", "--comment", comment]);
  } else if (again) {
    if (approved) steps.push(["issue", "edit", n, "--remove-label", "approved"]);
    if (closed) steps.push(["issue", "reopen", n]);
    steps.push(["issue", "comment", n, "--body", comment]);
  }
  return steps;
}

/** One-line Hebrew question: the body's `שאלה:` line if there is one, else the title. */
export function question(issue) {
  const m = /^שאלה:\s*(.+)$/m.exec(issue.body ?? "");
  return (m ? m[1] : issue.title).trim();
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

export const RETRY_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
/** Checks that must pass before a PR merges (the main branch ruleset). */
export const REQUIRED_CHECKS = ["app", "infra", "review"];
const FAILED = ["FAILURE", "CANCELLED", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"];

/**
 * The red dev PR to give one more dev run, or null: opened by our agent in the last
 * 3 days, not a draft, not retried yet, every check finished and a required one failed.
 * Newest first, so the latest work lands first.
 */
export function toRetry(prs, now) {
  const red = prs.filter((p) => {
    const checks = p.statusCheckRollup ?? [];
    return (
      TRUSTED.includes(p.author?.login) &&
      p.author.login !== "edoukr" &&
      !p.isDraft &&
      !(p.labels ?? []).some((l) => ["retried", "needs-human"].includes(l.name)) &&
      now - Date.parse(p.createdAt) <= RETRY_WINDOW_MS &&
      checks.length > 0 &&
      checks.every((c) => !c.status || c.status === "COMPLETED") &&
      checks.some((c) => REQUIRED_CHECKS.includes(c.name) && FAILED.includes(c.conclusion))
    );
  });
  red.sort((a, b) => b.number - a.number);
  return red[0] ?? null;
}

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" });
const json = (...args) => JSON.parse(gh(...args));

export const RETRY_DELAYS_MS = [1000, 3000, 8000];

/**
 * fetch that retries network errors and 5xx answers after each delay in `delays`
 * (1s, 3s, 8s by default). Other answers (including 4xx) come back as they are.
 * After the last retry the final error is thrown, or the final 5xx response returned.
 */
export async function fetchRetry(url, init, { delays = RETRY_DELAYS_MS, fetchFn = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= delays.length;
    try {
      const res = await fetchFn(url, init);
      if (res.status < 500 || last) return res;
      console.log(`fetch ${res.status}, retry ${attempt + 1}/${delays.length}`);
    } catch (err) {
      if (last) throw err;
      console.log(`fetch failed (${err?.cause?.code ?? err?.message}), retry ${attempt + 1}/${delays.length}`);
    }
    await sleep(delays[attempt]);
  }
}

/** Telegram call. A missed notification must not fail the run: errors are logged, result null. */
export async function tg(method, params, opts) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;
  try {
    const res = await fetchRetry(
      `https://api.telegram.org/bot${token}/${method}`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(params) },
      opts,
    );
    const body = await res.json();
    if (!body.ok) console.log(`telegram ${method}: ${body.description}`);
    return body.result ?? null;
  } catch (err) {
    console.log(`telegram ${method} failed: ${err?.cause?.code ?? err?.message}`);
    return null;
  }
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

function applyDecision(d, dry) {
  const issue = json("issue", "view", String(d.issue), "--json", "number,title,labels,author,state,stateReason");
  const steps = decisionSteps(d, issue);
  if (!steps) return console.log(`decision ignored: #${d.issue} can't change any more (build started or not a proposal)`);
  console.log(`decision: ${d.pick} #${d.issue}`);
  if (!dry) for (const step of steps) gh(...step);
}

const listIssues = () =>
  json("issue", "list", "--state", "open", "--limit", "200", "--json", "number,title,body,labels,url,updatedAt,author");

async function main() {
  const dry = process.argv.includes("--dry-run");
  const chatId = process.env.TELEGRAM_CHAT_ID;

  const decision = deckDecision(process.env.DECK_DECISION);
  if (decision) {
    applyDecision(decision, dry);
    if (!dry && (decision.pick === "option" || decision.pick === "text")) gh("workflow", "run", "build-queue.yml");
    return;
  }

  const update = webhookUpdate(process.env.TELEGRAM_UPDATE);
  if (update) {
    // An answer from the webhook: apply it, then start a normal queue run (its own
    // concurrency group, so a second tap can't replace this one while it waits).
    await handleAnswers([update], chatId, dry, true);
    if (!dry) gh("workflow", "run", "build-queue.yml");
    return;
  }
  await readAnswers(chatId, dry);

  const issues = listIssues();
  const runs = json("run", "list", "--workflow", "claude.yml", "--limit", "20", "--json", "status");
  const devRunning = runs.some((r) => r.status !== "completed");
  const prs = json(
    "pr", "list", "--state", "open", "--limit", "200",
    "--json", "number,body,statusCheckRollup,author,labels,createdAt,isDraft",
  );
  const ciPending = prs.some((p) =>
    (p.statusCheckRollup ?? []).some((c) => c.status && c.status !== "COMPLETED"));

  // No per-issue Telegram questions (owner decision 2026-12-12): they wait for the deck.
  console.log(`waiting for the owner: ${toAsk(issues).map((i) => i.number).join(", ") || "none"}`);

  for (const i of stuck(issues, prs.map((p) => p.body ?? ""), devRunning, Date.now())) {
    console.log(`stuck: ${i.number}`);
    if (dry) continue;
    await tg("sendMessage", { chat_id: chatId, text: `⚠️ בנייה נתקעה (4 שעות בלי PR): ${i.title}\n${i.url}` });
    gh("issue", "edit", String(i.number), "--add-label", "notified");
  }

  if (devRunning || ciPending) return console.log(`busy: dev=${devRunning} ci=${ciPending}`);
  const retry = toRetry(prs, Date.now());
  if (retry) {
    console.log(`retry: PR ${retry.number}`);
    if (!dry) {
      // Label first: if the dispatch fails, the PR is not retried again and again.
      // Through the issues API: `issues: write` covers PR labels, so the queue needs no PR write access.
      gh("api", "-X", "POST", `repos/{owner}/{repo}/issues/${retry.number}/labels`, "-f", "labels[]=retried");
      gh("workflow", "run", "claude.yml", "-f", `pr=${retry.number}`);
    }
    return;
  }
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
