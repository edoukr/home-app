const { test } = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");

// Stub cloud deps so the pure logic can be tested without installing them.
const load = Module._load;
Module._load = (req, ...rest) => {
  if (req === "@google-cloud/functions-framework") return { cloudEvent() {} };
  if (req === "google-auth-library") return { GoogleAuth: class {} };
  if (req === "@google-cloud/firestore") return { Firestore: class {} };
  return load(req, ...rest);
};
const { shouldDisable, thresholdToNotify, budgetMessage } = require("./index.js");

test("disables when cost reaches budget", () => {
  assert.equal(shouldDisable({ costAmount: 20, budgetAmount: 20 }), true);
  assert.equal(shouldDisable({ costAmount: 25.5, budgetAmount: 20 }), true);
});

test("keeps billing under budget", () => {
  assert.equal(shouldDisable({ costAmount: 19.99, budgetAmount: 20 }), false);
});

test("ignores malformed messages", () => {
  assert.equal(shouldDisable({ budgetAmount: 20 }), false);
});

test("announces a crossed threshold once per period", () => {
  const msg = { alertThresholdExceeded: 0.5, costIntervalStart: "2026-12-01" };
  assert.equal(thresholdToNotify(msg, undefined), 0.5);
  assert.equal(thresholdToNotify(msg, { period: "2026-12-01", threshold: 0.5 }), null);
  assert.equal(thresholdToNotify(msg, { period: "2026-12-01", threshold: 0.25 }), 0.5);
  assert.equal(thresholdToNotify(msg, { period: "2026-11-01", threshold: 0.9 }), 0.5);
});

test("no threshold, no announcement", () => {
  assert.equal(thresholdToNotify({ costIntervalStart: "2026-12-01" }, undefined), null);
});

test("budget message in Hebrew with shekels", () => {
  const m = budgetMessage({ costAmount: 40, budgetAmount: 75, currencyCode: "ILS" }, 0.5);
  assert.match(m, /50%/);
  assert.match(m, /₪/);
  assert.match(budgetMessage({ costAmount: 75, budgetAmount: 75, currencyCode: "ILS" }, 1), /כובה/);
});
