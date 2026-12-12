const test = require("node:test");
const assert = require("node:assert");
const { pickLines, statusFor, buildMessage } = require("./index.js");

const OUT = `Terraform will perform the following actions:

  # google_secret_manager_secret.tmdb_token will be created
  + resource "google_secret_manager_secret" "tmdb_token" {
      + secret_id = "TMDB_TOKEN"
    }

  # google_cloud_run_v2_service.app will be updated in-place
  ~ resource "google_cloud_run_v2_service" "app" {
      ~ secret = "super-private"
    }

  # google_x.old will be destroyed
  # google_x.r must be replaced
Plan: 1 to add, 1 to change, 1 to destroy.
`;

test("pickLines keeps only resource lines and the Plan line", () => {
  const { resources, plan } = pickLines(OUT);
  assert.deepStrictEqual(resources, [
    "# google_secret_manager_secret.tmdb_token will be created",
    "# google_cloud_run_v2_service.app will be updated in-place",
    "# google_x.old will be destroyed",
    "# google_x.r must be replaced",
  ]);
  assert.strictEqual(plan, "Plan: 1 to add, 1 to change, 1 to destroy.");
});

test("pickLines handles CRLF, empty and missing output", () => {
  assert.deepStrictEqual(
    pickLines("# a.b will be created\r\nPlan: 1 to add, 0 to change, 0 to destroy.\r\n"),
    { resources: ["# a.b will be created"], plan: "Plan: 1 to add, 0 to change, 0 to destroy." },
  );
  assert.deepStrictEqual(pickLines(""), { resources: [], plan: null });
  assert.deepStrictEqual(pickLines(undefined), { resources: [], plan: null });
});

test("statusFor maps exit codes 0 / 1 / 2", () => {
  assert.strictEqual(statusFor(0), "nothing");
  assert.strictEqual(statusFor(1), "failed");
  assert.strictEqual(statusFor(2), "pending");
  assert.strictEqual(statusFor(137), "failed");
});

test("buildMessage: nothing sends nothing", () => {
  assert.deepStrictEqual(buildMessage(0, "", "u"), { status: "nothing", message: null });
});

test("buildMessage: failed says the check failed, no plan output", () => {
  const r = buildMessage(1, OUT, "https://run");
  assert.strictEqual(r.status, "failed");
  assert.ok(r.message.includes("https://run"));
  assert.ok(!r.message.includes("super-private"));
});

test("buildMessage: pending lists resources, Plan line and link", () => {
  const r = buildMessage(2, OUT, "https://run");
  assert.strictEqual(r.status, "pending");
  assert.ok(r.message.startsWith("🟠 יש שינויי תשתית שעוד לא הופעלו\n# google_secret"));
  assert.ok(r.message.includes("Plan: 1 to add"));
  assert.ok(r.message.endsWith("https://run"));
  assert.ok(!r.message.includes("super-private"));
});

test("buildMessage: pending without a Plan line", () => {
  const r = buildMessage(2, "# a.b will be created", "u");
  assert.strictEqual(r.message, "🟠 יש שינויי תשתית שעוד לא הופעלו\n# a.b will be created\nu");
});
