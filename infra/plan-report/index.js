// Turns `terraform plan -detailed-exitcode` output into a short, safe report.
// Only resource lines and the Plan: line are kept: the repo is public, never print the diff.
// Exit codes: 0 = nothing to apply, 1 = plan failed, 2 = changes pending.

const RESOURCE_LINE = /^\s*# \S.* will be (created|updated in-place|destroyed|replaced)\b.*$/;
const REPLACE_LINE = /^\s*# \S.* must be replaced\s*$/;
const PLAN_LINE = /^Plan: .*$/;

function pickLines(output) {
  const lines = String(output ?? "").split(/\r?\n/);
  const resources = [];
  let plan = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (RESOURCE_LINE.test(raw) || REPLACE_LINE.test(raw)) resources.push(line);
    else if (PLAN_LINE.test(line)) plan = line;
  }
  return { resources, plan };
}

function statusFor(exitCode) {
  if (exitCode === 0) return "nothing";
  if (exitCode === 2) return "pending";
  return "failed";
}

function buildMessage(exitCode, output, runUrl) {
  const status = statusFor(exitCode);
  if (status === "nothing") return { status, message: null };
  if (status === "failed") {
    return { status, message: `🔴 בדיקת התשתית נכשלה\n${runUrl}` };
  }
  const { resources, plan } = pickLines(output);
  const parts = ["🟠 יש שינויי תשתית שעוד לא הופעלו", ...resources];
  if (plan) parts.push(plan);
  parts.push(runUrl);
  return { status, message: parts.join("\n") };
}

module.exports = { pickLines, statusFor, buildMessage };

// Usage: node index.js <plan-output-file> <exit-code> <run-url> [message-file]
// Prints only the safe lines to the log and writes the Telegram text to message-file.
if (require.main === module) {
  const fs = require("node:fs");
  const [file, exitCode, runUrl, messageFile = "plan-message.txt"] = process.argv.slice(2);
  const out = fs.readFileSync(file, "utf8");
  const { status, message } = buildMessage(Number(exitCode), out, runUrl ?? "");
  const { resources, plan } = pickLines(out);
  for (const l of [...resources, ...(plan ? [plan] : [])]) console.log(l);
  if (message) fs.writeFileSync(messageFile, message);
  console.log(`status=${status}`);
}
