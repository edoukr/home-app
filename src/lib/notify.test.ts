import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { saveAccount } from "@/lib/gmail-accounts";
import { addItem } from "@/lib/inventory";
import { logUse } from "@/lib/inventory-usage";
import type { Chore } from "@/lib/chores";
import { savePause } from "@/lib/chore-pause";
import type { BankTransaction } from "@/lib/riseup";
import { bankMessage, billMessage, choreMessage, connectionMessage, listText, lowMessage, notifyAfterSync, runNotifications, sendTest, TEST_PAYLOAD, type Sender } from "./notify";
import { dropSubscription, listSubs, savePref, saveSubscription } from "./push";

// Wednesday 2026-12-02, 19:00 in Jerusalem.
const EVENING = new Date("2026-12-02T17:00:00Z");
const NOON = new Date("2026-12-02T10:00:00Z");
const NIGHT = new Date("2026-12-02T21:00:00Z");
const A = "a@x.com";
const B = "b@x.com";
const env = { AUTH_SECRET: "s", AUTH_GOOGLE_ID: "cid", AUTH_GOOGLE_SECRET: "csec" };

let db: ReturnType<typeof createMemoryDb>;
let send: ReturnType<typeof vi.fn<Sender>>;

const phone = (email: string, n = 1) =>
  saveSubscription(db, email, { endpoint: `https://push.example.com/${email}/${n}`, keys: { p256dh: "P", auth: "A" } }, NOON);

async function runningOutItem(name = "חלב") {
  const added = await addItem(db, { name, place: "מקרר", category: "מוצרי חלב וביצים", amount: "1", unit: "יח׳", want: "1", counted: "yes" }, NOON);
  if (!added.ok) throw new Error(JSON.stringify(added.errors));
  await logUse(db, added.item.id, new Date(EVENING.getTime() - 4 * 86_400_000));
  await logUse(db, added.item.id, new Date(EVENING.getTime() - 1 * 86_400_000));
  return added.item;
}

const tx = (id: string, over: Partial<BankTransaction> = {}) =>
  db.repo<BankTransaction>("bank-transactions").set(id, {
    date: "2026-12-01",
    businessName: "שופרסל",
    amount: 1000,
    categoryLabel: "",
    category: "מכולת",
    installment: "",
    accountNickname: "",
    status: "pending",
    likelyDuplicate: false,
    expenseId: "",
    syncedAt: "",
    ...over,
  });

const chore = (id: string, name: string, over: Partial<Chore> = {}) =>
  db.repo<Chore>("chores").set(id, { name, intervalDays: 7, lastDoneAt: null, effort: "small", minutes: null, weekday: null, createdAt: 0, ...over });

const payloads = () => send.mock.calls.map((c) => JSON.parse(c[1]) as { title: string; body: string; url: string; tag: string });

beforeEach(() => {
  db = createMemoryDb();
  send = vi.fn<Sender>(async () => "ok");
});

describe("message text", () => {
  it.each([
    [[], ""],
    [["חלב"], "חלב"],
    [["חלב", "ביצים", "לחם"], "חלב, ביצים, לחם"],
    [["חלב", "ביצים", "לחם", "שמן"], "חלב, ביצים, לחם ועוד 1"],
    [["א", "ב", "ג", "ד", "ה"], "א, ב, ג ועוד 2"],
  ])("listText(%j)", (names, text) => {
    expect(listText(names)).toBe(text);
  });
});

describe("pure messages", () => {
  const item = { id: "i1", name: "חלב" } as never;
  it("low: new items only, one a day", () => {
    expect(lowMessage([item], new Set(), "2026-12-02")).toMatchObject({ type: "low", body: "חלב", url: "/inventory/shopping", keys: ["low:i1", "low-day:2026-12-02"] });
    expect(lowMessage([], new Set(), "2026-12-02")).toBeUndefined();
    expect(lowMessage([item], new Set(["low:i1"]), "2026-12-02")).toBeUndefined();
    expect(lowMessage([item], new Set(["low-day:2026-12-02"]), "2026-12-02")).toBeUndefined();
    expect(lowMessage([item], new Set(["low-day:2026-12-01"]), "2026-12-02")).toBeDefined();
  });
  it("bank: says the total, once per new transaction and once a day", () => {
    expect(bankMessage(["t1", "t2"], new Set(["bank:t1"]), "2026-12-02")).toMatchObject({
      type: "bank",
      body: "2 תנועות מהבנק לאישור",
      url: "/expenses/inbox",
      keys: ["bank:t2", "bank-day:2026-12-02"],
    });
    expect(bankMessage([], new Set(), "2026-12-02")).toBeUndefined();
    expect(bankMessage(["t1"], new Set(["bank:t1"]), "2026-12-02")).toBeUndefined();
    expect(bankMessage(["t1"], new Set(["bank-day:2026-12-02"]), "2026-12-02")).toBeUndefined();
  });
  it("chore: evening only, once a day", () => {
    expect(choreMessage(["כלים"], new Set(), "2026-12-02", 18)).toMatchObject({ type: "chore", body: "כלים", url: "/chores", keys: ["chore-day:2026-12-02"] });
    expect(choreMessage(["כלים"], new Set(), "2026-12-02", 17)).toBeUndefined();
    expect(choreMessage([], new Set(), "2026-12-02", 20)).toBeUndefined();
    expect(choreMessage(["כלים"], new Set(["chore-day:2026-12-02"]), "2026-12-02", 20)).toBeUndefined();
  });
  it("connection: once per break", () => {
    expect(connectionMessage("gmail", "t1", new Set())).toMatchObject({ type: "connection", title: "המייל מנותק", url: "/settings/gmail", keys: ["conn:gmail:t1"] });
    expect(connectionMessage("riseup", "t1", new Set())).toMatchObject({ title: "רייזאפ מנותק", url: "/settings/riseup", keys: ["conn:riseup:t1"] });
    expect(connectionMessage("riseup", "t1", new Set(["conn:riseup:t1"]))).toBeUndefined();
  });
});

describe("runNotifications", () => {
  it("does nothing without keys", async () => {
    expect(await runNotifications(db, undefined, env, EVENING)).toEqual({ sent: 0, skipped: "off" });
  });
  it("is quiet at night", async () => {
    await phone(A);
    await tx("t1");
    expect(await runNotifications(db, send, env, NIGHT)).toEqual({ sent: 0, skipped: "quiet" });
    expect(send).not.toHaveBeenCalled();
  });
  it("does nothing when nobody has a phone set up", async () => {
    await tx("t1");
    expect(await runNotifications(db, send, env, EVENING)).toEqual({ sent: 0, skipped: "nobody" });
  });
  it("says nothing when there is nothing to say", async () => {
    await phone(A);
    expect(await runNotifications(db, send, env, EVENING)).toEqual({ sent: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it("tells about bank transactions once, and again only for new ones the next day", async () => {
    await phone(A);
    await tx("t1");
    await tx("t2", { status: "approved" });
    expect(await runNotifications(db, send, env, EVENING)).toEqual({ sent: 1 });
    expect(payloads()).toEqual([{ title: "תנועות מהבנק", body: "תנועה אחת מהבנק לאישור", url: "/expenses/inbox", tag: "bank" }]);
    // Same transactions: no repeat, now or tomorrow.
    await runNotifications(db, send, env, new Date(EVENING.getTime() + 600_000));
    await runNotifications(db, send, env, new Date(EVENING.getTime() + 86_400_000));
    expect(send).toHaveBeenCalledTimes(1);
    // A new one on the same day waits for tomorrow (one message a day).
    await tx("t3");
    await runNotifications(db, send, env, new Date(EVENING.getTime() + 600_000));
    expect(send).toHaveBeenCalledTimes(1);
    await runNotifications(db, send, env, new Date(EVENING.getTime() + 86_400_000));
    expect(payloads()[1].body).toBe("2 תנועות מהבנק לאישור");
  });

  it("tells about something running out, once", async () => {
    await phone(A);
    await runningOutItem("חלב");
    await addItem(db, { name: "אורז", place: "מזווה", category: "אחר", amount: "5", unit: "יח׳", want: "1", counted: "yes" }, NOON);
    await runNotifications(db, send, env, EVENING);
    expect(payloads()).toEqual([{ title: "עומד להיגמר", body: "חלב", url: "/inventory/shopping", tag: "low" }]);
    await runNotifications(db, send, env, new Date(EVENING.getTime() + 600_000));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("skips an item that was dismissed for now", async () => {
    await phone(A);
    const item = await runningOutItem();
    await db.repo<{ id: string; hiddenUntil: string | null }>("inventory").update(item.id, { hiddenUntil: "2026-12-10T00:00:00Z" });
    await runNotifications(db, send, env, EVENING);
    expect(send).not.toHaveBeenCalled();
    await db.repo<{ id: string; hiddenUntil: string | null }>("inventory").update(item.id, { hiddenUntil: "2026-12-01T00:00:00Z" });
    await runNotifications(db, send, env, EVENING);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("bill: once per bill per month, one message a day", () => {
    expect(billMessage(["גז", "מים"], "2026-12", new Set(), "2026-12-13")).toMatchObject({
      type: "bill",
      body: "גז, מים",
      url: "/expenses/bills",
      keys: ["bill:2026-12:גז", "bill:2026-12:מים", "bill-day:2026-12-13"],
    });
    expect(billMessage(["גז", "מים"], "2026-12", new Set(["bill:2026-12:גז"]), "2026-12-13")?.body).toBe("מים");
    expect(billMessage(["גז"], "2026-12", new Set(["bill:2026-12:גז"]), "2026-12-13")).toBeUndefined();
    expect(billMessage([], "2026-12", new Set(), "2026-12-13")).toBeUndefined();
    expect(billMessage(["גז"], "2026-12", new Set(["bill-day:2026-12-13"]), "2026-12-13")).toBeUndefined();
  });

  it("tells about a regular bill that did not come by its usual day, once", async () => {
    await phone(A);
    await db.repo("expenses").set("e1", { amount: 9500, category: "חשבונות", note: "גז", date: "2026-11-01", paidBy: A, createdAt: "" });
    await runNotifications(db, send, env, NOON);
    expect(payloads()).toEqual([{ title: "חשבון שעוד לא הגיע", body: "גז", url: "/expenses/bills", tag: "bill" }]);
    await runNotifications(db, send, env, new Date(NOON.getTime() + 600_000));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("says nothing about a bill that came", async () => {
    await phone(A);
    await db.repo("expenses").set("e1", { amount: 9500, category: "חשבונות", note: "גז", date: "2026-11-01", paidBy: A, createdAt: "" });
    await db.repo("expenses").set("e2", { amount: 9500, category: "חשבונות", note: "גז", date: "2026-12-01", paidBy: A, createdAt: "" });
    await runNotifications(db, send, env, NOON);
    expect(send).not.toHaveBeenCalled();
  });

  it("reminds about today's chore only in the evening, and only if it is not done", async () => {
    await phone(A);
    await chore("c1", "שטיפת כלים");
    await runNotifications(db, send, env, NOON);
    expect(send).not.toHaveBeenCalled();
    await runNotifications(db, send, env, EVENING);
    expect(payloads()).toEqual([{ title: "עוד לא סימנתם להיום", body: "שטיפת כלים", url: "/chores", tag: "chore" }]);
    await runNotifications(db, send, env, new Date(EVENING.getTime() + 600_000));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not remind when the chore is done", async () => {
    await phone(A);
    await chore("c1", "שטיפת כלים", { lastDoneAt: EVENING.getTime() - 3_600_000 });
    await runNotifications(db, send, env, EVENING);
    expect(send).not.toHaveBeenCalled();
  });

  it("does not remind during a pause", async () => {
    await phone(A);
    await chore("c1", "שטיפת כלים");
    await savePause(db, { from: "01/12/2026", to: "10/12/2026" }, EVENING.getTime());
    await runNotifications(db, send, env, EVENING);
    expect(send).not.toHaveBeenCalled();
  });

  it("tells the owner of a broken RiseUp, not the other person", async () => {
    await phone(A);
    await phone(B);
    await db.repo<{ id: string; name: string }>("users").set(A, { name: "א" });
    await db.repo<{ id: string; name: string }>("users").set(B, { name: "ב" });
    await db.repo<{ id: string; owner: string }>("settings").set("riseup-account", { owner: B });
    await db.repo<{ id: string; status: string; lastSyncAt: string; lastOkAt: string }>("settings").set("riseup", {
      status: "expired",
      lastSyncAt: "2026-12-02T16:50:00Z",
      lastOkAt: "2026-12-01T10:00:00Z",
    });
    await runNotifications(db, send, env, EVENING);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].endpoint).toContain(B);
    expect(payloads()[0]).toMatchObject({ title: "רייזאפ מנותק", tag: "connection" });
    await runNotifications(db, send, env, new Date(EVENING.getTime() + 600_000));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not tell about a RiseUp that works", async () => {
    await phone(A);
    await db.repo<{ id: string; owner: string }>("settings").set("riseup-account", { owner: A });
    await db.repo<{ id: string; status: string; lastSyncAt: string; lastOkAt: string }>("settings").set("riseup", {
      status: "ok",
      lastSyncAt: "2026-12-02T16:50:00Z",
      lastOkAt: "2026-12-02T16:50:00Z",
    });
    await runNotifications(db, send, env, EVENING);
    expect(send).not.toHaveBeenCalled();
  });

  it("tells the person whose Gmail needs a reconnect", async () => {
    await phone(A);
    await phone(B);
    await saveAccount(db, A, "R", "a@gmail.com", env, NOON);
    await saveAccount(db, B, "R", "b@gmail.com", env, NOON);
    await db.repo<{ id: string; status: string }>("gmail-accounts").update(A, { status: "reauth" });
    await runNotifications(db, send, env, EVENING);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].endpoint).toContain(A);
    expect(payloads()[0]).toMatchObject({ title: "המייל מנותק", url: "/settings/gmail" });
  });

  it("a person who turned a type off does not get it", async () => {
    await phone(A);
    await phone(B);
    await tx("t1");
    await chore("c1", "כלים");
    await runningOutItem();
    for (const type of ["low", "bank", "chore", "connection", "bill"]) await savePref(db, A, type, false);
    await runNotifications(db, send, env, EVENING);
    expect(send.mock.calls.every((c) => c[0].endpoint.includes(B))).toBe(true);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("sends to every phone of a person", async () => {
    await phone(A, 1);
    await phone(A, 2);
    await tx("t1");
    expect(await runNotifications(db, send, env, EVENING)).toEqual({ sent: 1 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("drops a phone that is gone, and counts the message as sent if another phone got it", async () => {
    await phone(A, 1);
    await phone(A, 2);
    send.mockImplementation(async (sub) => (sub.endpoint.endsWith("/1") ? "gone" : "ok"));
    await tx("t1");
    expect(await runNotifications(db, send, env, EVENING)).toEqual({ sent: 1 });
    expect((await listSubs(db, A)).map((s) => s.endpoint)).toEqual([`https://push.example.com/${A}/2`]);
  });

  it("tries again later when the send failed", async () => {
    await phone(A);
    send.mockResolvedValue("error");
    await tx("t1");
    expect(await runNotifications(db, send, env, EVENING)).toEqual({ sent: 0 });
    send.mockResolvedValue("ok");
    expect(await runNotifications(db, send, env, new Date(EVENING.getTime() + 600_000))).toEqual({ sent: 1 });
  });

  it("uses the process env and the clock by default", async () => {
    expect((await runNotifications(db, send)).sent).toBe(0);
  });
});

describe("notifyAfterSync", () => {
  it("returns the result", async () => {
    expect(await notifyAfterSync(db, undefined, env, EVENING)).toEqual({ sent: 0, skipped: "off" });
    expect((await notifyAfterSync(db, send)).sent).toBe(0);
  });
  it("never throws", async () => {
    await phone(A);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockRejectedValue(new Error("boom"));
    await tx("t1");
    expect(await notifyAfterSync(db, send, env, EVENING)).toEqual({ sent: 0, skipped: "off" });
    expect(spy).toHaveBeenCalledWith("notify: failed");
    spy.mockRestore();
  });
});

describe("sendTest", () => {
  it("does nothing without keys", async () => {
    expect(await sendTest(db, undefined, A)).toBe(0);
  });
  it("sends to my phones only and counts the ones that got it", async () => {
    await phone(A, 1);
    await phone(A, 2);
    await phone(A, 3);
    await phone(B);
    send.mockImplementation(async (sub) => (sub.endpoint.endsWith("/1") ? "ok" : sub.endpoint.endsWith("/2") ? "gone" : "error"));
    expect(await sendTest(db, send, A)).toBe(1);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[0][1]).toBe(TEST_PAYLOAD);
    expect(await listSubs(db, A)).toHaveLength(2);
  });
  it("a person with no phone gets zero", async () => {
    expect(await sendTest(db, send, A)).toBe(0);
    await dropSubscription(db, "nothing");
  });
});
