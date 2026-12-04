const functions = require("@google-cloud/functions-framework");
const { GoogleAuth } = require("google-auth-library");
const { Firestore } = require("@google-cloud/firestore");

const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-billing"] });

/** Pure decision: disable only when spend reached the budget. */
function shouldDisable(msg) {
  return typeof msg.costAmount === "number" && msg.costAmount >= msg.budgetAmount;
}

/**
 * Which threshold (0.25, 0.5…) to announce, if any. Budget messages repeat many
 * times a day; announce each crossed threshold once per budget period.
 */
function thresholdToNotify(msg, last) {
  const t = msg.alertThresholdExceeded;
  if (typeof t !== "number") return null;
  const samePeriod = last && last.period === msg.costIntervalStart;
  if (samePeriod && last.threshold >= t) return null;
  return t;
}

function formatMoney(amount, currency) {
  return new Intl.NumberFormat("he-IL", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

function budgetMessage(msg, threshold) {
  const pct = Math.round(threshold * 100);
  const icon = threshold >= 1 ? "🛑" : threshold >= 0.9 ? "🔴" : "💰";
  const spent = formatMoney(msg.costAmount, msg.currencyCode);
  const budget = formatMoney(msg.budgetAmount, msg.currencyCode);
  const tail = threshold >= 1 ? "\nהחיוב בפרויקט כובה אוטומטית. האפליקציה לא תעבוד עד שיודלק מחדש." : "";
  return `${icon} ענן: עברנו ${pct}% מהתקציב החודשי\n${spent} מתוך ${budget}${tail}`;
}

async function sendTelegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text }),
  });
}

async function disableBilling(projectId) {
  const client = await auth.getClient();
  const url = `https://cloudbilling.googleapis.com/v1/projects/${projectId}/billingInfo`;
  await client.request({ url, method: "PUT", data: { billingAccountName: "" } });
}

functions.cloudEvent("killswitch", async (event) => {
  const msg = JSON.parse(Buffer.from(event.data.message.data, "base64").toString());
  console.log(`budget update: cost=${msg.costAmount} budget=${msg.budgetAmount}`);

  // Keep the latest spend for the daily summary, and announce new thresholds.
  const doc = new Firestore().collection("ops").doc("budget");
  const last = (await doc.get()).data()?.notified;
  const threshold = thresholdToNotify(msg, last);
  await doc.set(
    {
      costAmount: msg.costAmount,
      budgetAmount: msg.budgetAmount,
      currencyCode: msg.currencyCode,
      period: msg.costIntervalStart,
      updatedAt: new Date().toISOString(),
      ...(threshold !== null ? { notified: { period: msg.costIntervalStart, threshold } } : {}),
    },
    { merge: true },
  );
  if (threshold !== null) await sendTelegram(budgetMessage(msg, threshold));

  if (!shouldDisable(msg)) return;
  const projectId = process.env.GOOGLE_CLOUD_PROJECT || (await auth.getProjectId());
  console.warn(`Budget reached. Disabling billing for ${projectId}`);
  await disableBilling(projectId);
});

module.exports = { shouldDisable, thresholdToNotify, budgetMessage };
