import { describe, expect, it, vi } from "vitest";
import { fetchRetry, tg, answers, canDecide, decisionComment, decisionSteps, deckDecision, nextToBuild, question, severity, stuck, STUCK_MS, toAsk, toRetry, RETRY_WINDOW_MS, webhookUpdate } from "./build-queue.mjs";

const issue = (number, labels, body = "", extra = {}) => ({
  number,
  title: `Issue ${number}`,
  body,
  labels: labels.map((name) => ({ name })),
  url: `https://github.com/x/y/issues/${number}`,
  updatedAt: "2026-12-08T10:00:00Z",
  author: { login: "app/claude" },
  ...extra,
});

describe("severity", () => {
  it.each([
    ["Severity: high\nsteps", 0],
    ["Severity: Medium", 1],
    ["intro\nseverity: low", 2],
    ["no line", 3],
    [undefined, 3],
  ])("%s -> %i", (body, want) => expect(severity(body)).toBe(want));
});

describe("nextToBuild", () => {
  it("takes the most severe bug, then the oldest", () => {
    const issues = [
      issue(5, ["qa"], "Severity: low"),
      issue(9, ["qa"], "Severity: high"),
      issue(7, ["qa"], "Severity: high"),
      issue(3, ["qa"]),
    ];
    expect(nextToBuild(issues)?.number).toBe(7);
  });

  it("skips decisions, builds in flight, run logs and blocked issues", () => {
    const issues = [
      issue(1, ["ux"]),
      issue(2, ["qa", "agent:build"]),
      issue(3, ["qa", "question"]),
      issue(4, ["qa"], "", { title: "QA run 2026-12-08 workshop" }),
      issue(5, ["qa", "needs-human"]),
      issue(6, ["design"]),
      issue(8, ["sre"]),
    ];
    expect(nextToBuild(issues)).toBeNull();
  });

  it("never builds a proposal without the owner, even one labelled qa", () => {
    const issues = [issue(1, ["dev"]), issue(2, ["proposal"]), issue(3, ["qa", "proposal"]), issue(4, ["qa", "dev"])];
    expect(nextToBuild(issues)).toBeNull();
    expect(toAsk(issues).map((i) => i.number)).toEqual([1, 2, 3, 4]);
  });
});

describe("asking the owner", () => {
  it("lists open decisions, oldest first; old Telegram asks still wait", () => {
    const issues = [
      issue(6, ["design"]),
      issue(4, ["ux"]),
      issue(5, ["ux", "asked"]),
      issue(7, ["ready"]),
      issue(8, ["question", "agent:build"]),
      issue(9, ["qa"]),
      issue(10, ["proposal", "needs-work"]),
    ];
    expect(toAsk(issues).map((i) => i.number)).toEqual([4, 5, 6, 7]);
  });

  it("uses the Hebrew question line when there is one", () => {
    expect(question(issue(1, ["ux"], "intro\nשאלה: לאחד את שורות הכסף?\nmore"))).toBe("לאחד את שורות הכסף?");
    expect(question(issue(2, ["ux"]))).toBe("Issue 2");
  });

  it("does not ask again once approved", () => {
    expect(toAsk([issue(4, ["ux", "approved"])])).toEqual([]);
  });
});

describe("answers from Telegram", () => {
  const chat = { id: 123 };
  const asked = { message_id: 50, chat, text: "🙋 צריך החלטה שלך:\nq\nhttps://github.com/x/y/issues/704" };

  it("reads button taps and replies from the owner's chat only", () => {
    const updates = [
      { update_id: 1, callback_query: { id: "a", data: "ok:704", message: asked } },
      { update_id: 2, callback_query: { id: "b", data: "no:705", message: { ...asked, message_id: 51 } } },
      { update_id: 3, message: { message_id: 60, chat, text: "רק שורה אחת", reply_to_message: asked } },
      { update_id: 4, callback_query: { id: "c", data: "ok:1", message: { ...asked, chat: { id: 999 } } } },
      { update_id: 5, callback_query: { id: "d", data: "rm -rf", message: asked } },
      { update_id: 6, callback_query: { id: "e", message: asked } },
      { update_id: 7, message: { message_id: 61, chat, text: "hi" } },
      { update_id: 8, message: { message_id: 62, chat: { id: 999 }, text: "x", reply_to_message: asked } },
      { update_id: 9, message: { message_id: 63, chat, reply_to_message: asked } },
      { update_id: 10, callback_query: { id: "f", data: "ok:2" } },
    ];
    expect(answers(updates, "123")).toEqual([
      { kind: "ok", issue: 704, chatId: 123, messageId: 50, callbackId: "a" },
      { kind: "no", issue: 705, chatId: 123, messageId: 51, callbackId: "b" },
      { kind: "note", issue: 704, chatId: 123, messageId: 60, text: "רק שורה אחת" },
    ]);
  });
});

describe("strangers", () => {
  it("are never built or asked about", () => {
    const stranger = { author: { login: "someone" } };
    expect(nextToBuild([issue(1, ["qa"], "Severity: high", stranger)])).toBeNull();
    expect(nextToBuild([issue(2, ["ux", "approved"], "", { author: undefined })])).toBeNull();
    expect(toAsk([issue(3, ["ux"], "", stranger)])).toEqual([]);
  });
});

describe("approved decisions", () => {
  it("are built before bugs", () => {
    const issues = [issue(9, ["qa"], "Severity: high"), issue(12, ["ux", "approved", "asked"])];
    expect(nextToBuild(issues)?.number).toBe(12);
  });

  it("wait to be approved", () => {
    expect(nextToBuild([issue(12, ["ux", "asked"]), issue(13, ["qa", "ready"])])).toBeNull();
  });
});

describe("stuck", () => {
  const now = Date.parse("2026-12-08T10:00:00Z") + STUCK_MS + 1;
  const issues = [
    issue(1, ["qa", "agent:build"]),
    issue(2, ["qa", "agent:build"]),
    issue(3, ["qa", "agent:build", "notified"]),
    issue(4, ["qa", "agent:build"], "", { updatedAt: "2026-12-08T13:00:00Z" }),
    issue(5, ["qa"]),
  ];

  it("flags old builds with no PR", () => {
    expect(stuck(issues, ["Closes #2"], false, now).map((i) => i.number)).toEqual([1]);
  });

  it("does not match a PR for a longer number", () => {
    expect(stuck([issue(1, ["agent:build"])], ["Closes #12"], false, now).map((i) => i.number)).toEqual([1]);
  });

  it("waits while a dev run is going", () => {
    expect(stuck(issues, [], true, now)).toEqual([]);
  });
});

describe("webhook update", () => {
  it("reads the update the app's webhook passed in", () => {
    const u = { update_id: 1, callback_query: { id: "c", data: "ok:4", message: { message_id: 2, chat: { id: 555 } } } };
    expect(webhookUpdate(JSON.stringify(u))).toEqual(u);
    expect(answers([webhookUpdate(JSON.stringify(u))], "555")).toEqual([
      { kind: "ok", issue: 4, chatId: 555, messageId: 2, callbackId: "c" },
    ]);
  });

  it.each([undefined, "", "not json", "null", "3"])("ignores %s", (input) => expect(webhookUpdate(input)).toBeNull());
});

describe("deck decisions", () => {
  const input = (d) => JSON.stringify(d);

  it("reads a pick", () => {
    expect(deckDecision(input({ issue: 7, pick: "option", option: " B. Undo toast ", rule: 2, deck: "2026-12-13" }))).toEqual({
      issue: 7,
      pick: "option",
      option: "B. Undo toast",
      rule: 2,
      deck: "2026-12-13",
    });
    expect(deckDecision(input({ issue: 7, pick: "no", option: "x", rule: -1, deck: "bad" }))).toEqual({
      issue: 7,
      pick: "no",
      option: undefined,
      rule: undefined,
      deck: "",
    });
    expect(deckDecision(input({ issue: 7, pick: "later" }))?.pick).toBe("later");
    expect(deckDecision(input({ issue: 7, pick: "text", text: ` כן, אבל ${"x".repeat(1200)} `, option: "A. x", deck: "2026-12-13" }))).toMatchObject({
      issue: 7,
      pick: "text",
      option: undefined,
      text: `כן, אבל ${"x".repeat(992)}`,
    });
    expect(deckDecision(input({ issue: 7, pick: "no", text: "x" }))?.text).toBeUndefined();
  });

  it.each([
    [undefined],
    ["not json"],
    ["null"],
    [JSON.stringify({ issue: "7", pick: "no" })],
    [JSON.stringify({ issue: 0, pick: "no" })],
    [JSON.stringify({ issue: 7, pick: "yes" })],
    [JSON.stringify({ issue: 7, pick: "option" })],
    [JSON.stringify({ issue: 7, pick: "option", option: "  " })],
    [JSON.stringify({ issue: 7, pick: "text" })],
    [JSON.stringify({ issue: 7, pick: "text", text: " " })],
    [JSON.stringify({ issue: 7, pick: "text", text: 5 })],
  ])("refuses %s", (raw) => expect(deckDecision(raw)).toBeNull());

  it("writes the comment the dev agent builds from", () => {
    const pick = deckDecision(input({ issue: 7, pick: "option", option: "B. line one\nline two", deck: "2026-12-13" }));
    expect(decisionComment(pick)).toBe(
      "Chosen in the decision deck (2026-12-13):\n\n> B. line one\n> line two\n\n" +
        "Build this option. Record the decision in `PRODUCT.md` in the same PR.",
    );
    const rule = deckDecision(input({ issue: 7, pick: "option", option: "A. x", rule: 2 }));
    expect(decisionComment(rule)).toContain("Chosen in the decision deck:");
    expect(decisionComment(rule)).toContain("This changes rule 2 in `PRODUCT.md`");
    expect(decisionComment(deckDecision(input({ issue: 7, pick: "no", deck: "2026-12-13" })))).toBe(
      "Declined in the decision deck (2026-12-13). Don't propose it again.",
    );
    const words = deckDecision(input({ issue: 7, pick: "text", text: "אפשרות א\nבלי הטוסט", deck: "2026-12-13" }));
    expect(decisionComment(words)).toBe(
      "Edo answered in his own words in the decision deck (2026-12-13), instead of picking an option:\n\n> אפשרות א\n> בלי הטוסט\n\n" +
        "This is his decision: build what he wrote (it may pick, change or combine the options). Record it in `PRODUCT.md` in the same PR.\n" +
        "If it is a question, or not clear enough to build, don't guess: answer in a comment, update the deck part to match, and remove `approved` so it goes back to the next deck.",
    );
    const wordsRule = decisionComment(deckDecision(input({ issue: 7, pick: "text", text: "x", rule: 2 })), true);
    expect(wordsRule).toContain("instead of picking an option: This replaces the earlier pick.");
    expect(wordsRule).toContain("if his answer keeps the change, update the rule in the same PR.");
    expect(decisionComment(deckDecision(input({ issue: 7, pick: "later" })), true)).toBe(
      "Moved back in the decision deck: Edo decides in a later deck. This replaces the earlier pick.",
    );
  });

  it("lets a pick change until the build starts", () => {
    expect(canDecide(issue(7, ["ux"]))).toBe(true);
    expect(canDecide(issue(7, ["ux", "approved"], "", { state: "OPEN" }))).toBe(true);
    expect(canDecide(issue(7, ["ux"], "", { state: "CLOSED", stateReason: "NOT_PLANNED" }))).toBe(true);
    expect(canDecide(issue(7, ["ux"], "", { state: "CLOSED", stateReason: "COMPLETED" }))).toBe(false);
    expect(canDecide(issue(7, ["ux", "approved", "agent:build"]))).toBe(false);
    expect(canDecide(issue(7, ["qa"]))).toBe(false);
    expect(canDecide(issue(7, ["ux"], "", { author: { login: "stranger" } }))).toBe(false);
    expect(canDecide(issue(7, ["ux"], "", { title: "QA run 2026-12-12 kitchen" }))).toBe(false);
  });

  it("turns a pick into gh commands", () => {
    const d = (pick, option) => deckDecision(input({ issue: 7, pick, option, deck: "2026-12-13" }));
    const fresh = issue(7, ["ux"], "", { state: "OPEN" });
    const approved = issue(7, ["ux", "approved"], "", { state: "OPEN" });
    const declined = issue(7, ["ux"], "", { state: "CLOSED", stateReason: "NOT_PLANNED" });
    const verbs = (steps) => steps.map((s) => s.slice(1, 4).join(" "));

    expect(verbs(decisionSteps(d("option", "A. x"), fresh))).toEqual(["edit 7 --add-label", "comment 7 --body"]);
    expect(verbs(decisionSteps(d("option", "B. y"), declined))).toEqual(["reopen 7", "edit 7 --add-label", "comment 7 --body"]);
    const text = deckDecision(input({ issue: 7, pick: "text", text: "my way", deck: "2026-12-13" }));
    expect(verbs(decisionSteps(text, fresh))).toEqual(["edit 7 --add-label", "comment 7 --body"]);
    expect(verbs(decisionSteps(text, declined))).toEqual(["reopen 7", "edit 7 --add-label", "comment 7 --body"]);
    expect(decisionSteps(text, fresh)[1][4]).toContain("> my way");
    expect(decisionSteps(d("option", "B. y"), approved)[1][4]).toContain("This replaces the earlier pick.");
    expect(verbs(decisionSteps(d("no"), fresh))).toEqual(["close 7 --reason"]);
    expect(verbs(decisionSteps(d("no"), approved))).toEqual(["edit 7 --remove-label", "close 7 --reason"]);
    expect(verbs(decisionSteps(d("no"), declined))).toEqual(["comment 7 --body"]);
    expect(decisionSteps(d("later"), fresh)).toEqual([]);
    expect(verbs(decisionSteps(d("later"), approved))).toEqual(["edit 7 --remove-label", "comment 7 --body"]);
    expect(verbs(decisionSteps(d("later"), declined))).toEqual(["reopen 7", "comment 7 --body"]);
    expect(decisionSteps(d("no"), issue(7, ["ux", "agent:build"]))).toBeNull();
  });
});

describe("fetchRetry", () => {
  const res = (status, body = {}) => ({ status, json: async () => body });
  const fast = (fetchFn, delays = [1, 3, 8]) => ({ delays, fetchFn, sleep: vi.fn(async () => {}) });

  it("returns the first good answer without waiting", async () => {
    const o = fast(vi.fn(async () => res(200)));
    expect((await fetchRetry("u", {}, o)).status).toBe(200);
    expect(o.sleep).not.toHaveBeenCalled();
  });

  it("retries network errors and 5xx with 1s, 3s, 8s backoff", async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }))
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(res(502))
      .mockResolvedValueOnce(res(200));
    const o = fast(fetchFn, [1000, 3000, 8000]);
    expect((await fetchRetry("u", {}, o)).status).toBe(200);
    expect(o.sleep.mock.calls.map((c) => c[0])).toEqual([1000, 3000, 8000]);
  });

  it("does not retry 4xx", async () => {
    const o = fast(vi.fn(async () => res(400)));
    expect((await fetchRetry("u", {}, o)).status).toBe(400);
    expect(o.fetchFn).toHaveBeenCalledTimes(1);
  });

  it("throws the last error after 3 retries", async () => {
    const o = fast(
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    await expect(fetchRetry("u", {}, o)).rejects.toThrow("fetch failed");
    expect(o.fetchFn).toHaveBeenCalledTimes(4);
  });

  it("returns the last 5xx after 3 retries", async () => {
    const o = fast(vi.fn(async () => res(503)));
    expect((await fetchRetry("u", {}, o)).status).toBe(503);
    expect(o.fetchFn).toHaveBeenCalledTimes(4);
  });

  it("uses the default delays and real timers when not given", async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce(res(200));
    const p = fetchRetry("u", {}, { fetchFn });
    await vi.advanceTimersByTimeAsync(1000);
    expect((await p).status).toBe(200);
    vi.useRealTimers();
  });
});

describe("tg", () => {
  const opts = (fetchFn) => ({ delays: [0], fetchFn, sleep: async () => {} });
  const res = (body) => ({ status: 200, json: async () => body });

  it("does nothing without a token", async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    expect(await tg("sendMessage", {})).toBeNull();
  });

  it("returns the result, or null when Telegram says not ok", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "t";
    expect(await tg("m", {}, opts(async () => res({ ok: true, result: [1] })))).toEqual([1]);
    expect(await tg("m", {}, opts(async () => res({ ok: false, description: "bad" })))).toBeNull();
    expect(await tg("m", {}, opts(async () => res({ ok: true })))).toBeNull();
  });

  it("logs and returns null when the network keeps failing", async () => {
    process.env.TELEGRAM_BOT_TOKEN = "t";
    const reset = async () => {
      throw new TypeError("fetch failed", { cause: { code: "ETIMEDOUT" } });
    };
    const plain = async () => {
      throw new Error("boom");
    };
    expect(await tg("m", {}, opts(reset))).toBeNull();
    expect(await tg("m", {}, opts(plain))).toBeNull();
    delete process.env.TELEGRAM_BOT_TOKEN;
  });
});

describe("toRetry", () => {
  const now = Date.parse("2026-12-26T10:00:00Z");
  const check = (name, conclusion, status = "COMPLETED") => ({ __typename: "CheckRun", name, status, conclusion });
  const red = [check("app", "FAILURE"), check("infra", "SUCCESS"), check("review", "SUCCESS"), check("deploy", "SKIPPED")];
  const pr = (number, extra = {}) => ({
    number,
    author: { login: "app/claude" },
    labels: [],
    isDraft: false,
    createdAt: "2026-12-25T10:00:00Z",
    statusCheckRollup: red,
    ...extra,
  });

  it("picks the newest red dev PR", () => {
    expect(toRetry([pr(10), pr(12), pr(11)], now)?.number).toBe(12);
  });

  it("counts a failed review or a cancelled run as red", () => {
    const review = [check("app", "SUCCESS"), check("infra", "SUCCESS"), check("review", "FAILURE")];
    expect(toRetry([pr(1, { statusCheckRollup: review })], now)?.number).toBe(1);
    expect(toRetry([pr(2, { statusCheckRollup: [check("app", "CANCELLED")] })], now)?.number).toBe(2);
  });

  it("waits for every check to finish", () => {
    const running = [check("app", "FAILURE"), check("review", "", "IN_PROGRESS")];
    expect(toRetry([pr(1, { statusCheckRollup: running })], now)).toBeNull();
  });

  it("skips green PRs and PRs with no checks", () => {
    const green = [check("app", "SUCCESS"), check("infra", "SUCCESS"), check("review", "SUCCESS"), check("deploy", "FAILURE")];
    expect(toRetry([pr(1, { statusCheckRollup: green }), pr(2, { statusCheckRollup: [] }), pr(3, { statusCheckRollup: undefined })], now)).toBeNull();
  });

  it("gives each PR one retry, and skips drafts and PRs that wait for a person", () => {
    expect(toRetry([pr(1, { labels: [{ name: "retried" }] })], now)).toBeNull();
    expect(toRetry([pr(2, { labels: [{ name: "needs-human" }] })], now)).toBeNull();
    expect(toRetry([pr(3, { isDraft: true })], now)).toBeNull();
  });

  it("leaves PRs older than 3 days and PRs from people or strangers", () => {
    const old = new Date(now - RETRY_WINDOW_MS - 1000).toISOString();
    expect(toRetry([pr(1, { createdAt: old })], now)).toBeNull();
    expect(toRetry([pr(2, { author: { login: "edoukr" } }), pr(3, { author: { login: "stranger" } }), pr(4, { author: undefined })], now)).toBeNull();
    expect(toRetry([pr(5, { createdAt: new Date(now - RETRY_WINDOW_MS).toISOString() })], now)?.number).toBe(5);
  });
});
