import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { BankTransaction } from "./riseup";
import {
  ageText,
  attemptsText,
  buildConnections,
  buildDays,
  hasPending,
  dayHeading,
  failText,
  findStreaks,
  fixHint,
  fromText,
  isFailure,
  loadHistoryView,
  noteText,
  ownerOf,
  parseFilter,
  parsePerson,
  quietFoldText,
  rangeText,
  settleGmail,
  withoutLeftovers,
  type AccountState,
} from "./sync-history";
import type { SyncRun } from "./sync-log";

const NOW = new Date("2026-12-04T19:40:00Z"); // 21:40 in Jerusalem, Friday
const run = (over: Partial<SyncRun> = {}): SyncRun => ({
  id: "r",
  source: "riseup",
  startedAt: NOW.toISOString(),
  finishedAt: NOW.toISOString(),
  result: "ok",
  counts: {},
  note: "",
  manual: false,
  account: "עדו",
  ...over,
});
let n = 0;
const at = (iso: string, over: Partial<SyncRun> = {}) => run({ id: `r${++n}`, finishedAt: iso, startedAt: iso, ...over });

describe("words", () => {
  it("isFailure", () => {
    expect(isFailure("ok")).toBe(false);
    expect(isFailure("off")).toBe(false);
    for (const r of ["expired", "rate-limited", "error"] as const) expect(isFailure(r)).toBe(true);
  });
  it("failText", () => {
    expect(failText("riseup", "expired")).toBe("צריך טוקן חדש");
    expect(failText("gmail", "expired")).toBe("מנותק");
    expect(failText("gmail", "rate-limited")).toBe("יותר מדי בקשות");
    expect(failText("riseup", "error")).toBe("תקלה");
  });
  it("counts in words", () => {
    expect(attemptsText(1)).toBe("ניסיון אחד");
    expect(attemptsText(10)).toBe("10 ניסיונות");
    expect(quietFoldText(1)).toBe("עדכון אחד בלי חדש");
    expect(quietFoldText(18)).toBe("18 עדכונים בלי חדש");
  });
  it("noteText turns a backfill note into plain words", () => {
    expect(noteText("השלמה (14 עד עכשיו)")).toBe("קריאת 60 ימים אחורה · 14 מיילים");
    expect(noteText("השלמה (1 עד עכשיו)")).toBe("קריאת 60 ימים אחורה · מייל אחד");
    expect(noteText("השלמה: קריאת המיילים נכשלה")).toBe("השלמה: קריאת המיילים נכשלה");
    expect(noteText("")).toBe("");
  });
  it("dayHeading", () => {
    expect(dayHeading("2026-12-04", "2026-12-04")).toBe("היום");
    expect(dayHeading("2026-12-03", "2026-12-04")).toBe("אתמול");
    expect(dayHeading("2026-12-02", "2026-12-04")).toBe("יום רביעי, 2 בדצמבר");
  });
  it("fromText", () => {
    expect(fromText("2026-12-04T12:34:00Z", NOW)).toBe("מאז 14:34");
    expect(fromText("2026-12-03T18:34:00Z", NOW)).toBe("מאז אתמול 20:34");
    expect(fromText("2026-12-01T18:34:00Z", NOW)).toBe("מאז 01/12/2026 20:34");
  });
  it("ageText", () => {
    expect(ageText(NOW.toISOString(), NOW)).toBe("עכשיו");
    expect(ageText("2026-12-04T19:50:00Z", NOW)).toBe("עכשיו");
    expect(ageText("2026-12-04T19:20:00Z", NOW)).toBe("לפני 20 דק׳");
    expect(ageText("2026-12-04T18:30:00Z", NOW)).toBe("לפני שעה");
    expect(ageText("2026-12-04T14:30:00Z", NOW)).toBe("לפני 5 שעות");
    expect(ageText("2026-12-02T14:30:00Z", NOW)).toBe("02/12/2026 16:30");
  });
  it("rangeText", () => {
    expect(rangeText("2026-12-04T12:34:00Z", "2026-12-04T12:34:00Z", NOW)).toBe("14:34");
    expect(rangeText("2026-12-04T09:34:00Z", "2026-12-04T12:34:00Z", NOW)).toBe("11:34–14:34");
    expect(rangeText("2026-12-03T18:34:00Z", "2026-12-04T05:34:00Z", NOW)).toBe("אתמול 20:34–07:34");
  });
  it("fixHint says what to do and where", () => {
    expect(fixHint("riseup", "expired", "עדו")).toEqual({ text: "צריך טוקן חדש ברייזאפ", href: "/settings/riseup", linkText: "לרייזאפ" });
    expect(fixHint("gmail", "expired", "דפנה").text).toBe("צריך לחבר מחדש את המייל של דפנה");
    expect(fixHint("gmail", "expired", "—").text).toBe("צריך לחבר מחדש את המייל");
    expect(fixHint("gmail", "expired", "").text).toBe("צריך לחבר מחדש את המייל");
    expect(fixHint("gmail", "expired", "דפנה").href).toBe("");
    expect(fixHint("riseup", "rate-limited", "עדו").text).toBe("נחכה וננסה שוב");
    expect(fixHint("riseup", "error", "עדו").text).toBe("ננסה שוב בעדכון הבא");
  });
});

describe("findStreaks", () => {
  it("joins failures of one connection and one result; a success or another result ends it", () => {
    const runs = [
      at("2026-12-04T19:00:00Z", { id: "a", result: "expired" }),
      at("2026-12-04T18:00:00Z", { id: "b", result: "expired" }),
      at("2026-12-04T17:00:00Z", { id: "c", result: "error" }),
      at("2026-12-04T16:00:00Z", { id: "d", result: "ok" }),
      at("2026-12-04T15:00:00Z", { id: "e", result: "error" }),
      at("2026-12-04T14:00:00Z", { id: "x", result: "expired", account: "דפנה" }),
    ];
    const { head, rest, open } = findStreaks(runs);
    expect([...head.keys()]).toEqual(["a", "c", "e", "x"]);
    expect([...rest]).toEqual(["b"]);
    expect(head.get("a")).toMatchObject({ count: 2, open: true, startIso: "2026-12-04T18:00:00Z", endIso: "2026-12-04T19:00:00Z" });
    expect(head.get("c")).toMatchObject({ count: 1, open: false });
    expect(head.get("e")).toMatchObject({ open: false });
    expect([...open.keys()]).toEqual(["riseup|עדו", "riseup|דפנה"]);
  });
});

describe("buildConnections", () => {
  it("one line per connection, failing first", () => {
    const runs = [
      at("2026-12-04T19:30:00Z", { source: "gmail", account: "עדו" }),
      at("2026-12-04T19:20:00Z", { source: "gmail", account: "דפנה", result: "expired" }),
      at("2026-12-04T18:20:00Z", { source: "gmail", account: "דפנה", result: "expired" }),
      at("2026-12-04T19:10:00Z", { source: "riseup", account: "עדו" }),
      at("2026-12-04T19:00:00Z", { source: "riseup", account: "" , result: "off" }),
    ];
    const lines = buildConnections(runs, NOW);
    expect(lines.map((l) => [l.title, l.text, l.failed])).toEqual([
      ["מייל · דפנה", "מנותק מאז 20:20 (2 ניסיונות)", true],
      ["מייל · עדו", "תקין · היום 21:30", false],
      ["רייזאפ · עדו", "תקין · היום 21:10", false],
    ]);
    expect(lines[0].streak?.count).toBe(2);
    expect(lines[1].lastAt).toBe("2026-12-04T19:30:00Z");
  });
  it("drops the no-owner group when the source has an owned one, keeps it when alone", () => {
    const old = at("2026-12-04T19:00:00Z", { source: "riseup", account: "", result: "off" });
    const owned = at("2026-12-04T19:10:00Z", { source: "riseup", account: "עדו" });
    const mail = at("2026-12-04T19:05:00Z", { source: "gmail", account: "" });
    expect(buildConnections([owned, old, mail], NOW).map((l) => l.title)).toEqual(["מייל · —", "רייזאפ · עדו"]);
    expect(buildConnections([old], NOW).map((l) => l.title)).toEqual(["רייזאפ · —"]);
    expect(withoutLeftovers([owned, old, mail])).toEqual([owned, mail]);
  });
  it("a failure that was fixed is not a line of its own", () => {
    const lines = buildConnections([at("2026-12-04T19:00:00Z"), at("2026-12-04T18:00:00Z", { result: "error" })], NOW);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ failed: false, streak: undefined });
  });
  it("nothing ran", () => {
    expect(buildConnections([], NOW)).toEqual([]);
  });
});

describe("buildDays", () => {
  it("day headers, quiet runs folded per day and connection, one row per failure streak", () => {
    const hourly = (day: string, hours: number[], over: Partial<SyncRun> = {}) =>
      hours.map((h) => at(`${day}T${String(h).padStart(2, "0")}:00:00Z`, over));
    const runs = [
      at("2026-12-04T18:36:00Z", { id: "news", counts: { added: 3 }, note: "", manual: true }),
      ...hourly("2026-12-04", [18, 17, 16]),
      at("2026-12-04T17:30:00Z", { id: "g1", source: "gmail", account: "דפנה", result: "expired" }),
      at("2026-12-04T16:30:00Z", { id: "g2", source: "gmail", account: "דפנה", result: "expired" }),
      at("2026-12-03T10:00:00Z", { id: "old1", result: "expired" }),
      at("2026-12-03T09:00:00Z", { id: "old2", result: "expired" }),
      at("2026-12-03T08:00:00Z", { id: "okk" }),
      at("2026-12-03T07:00:00Z", { id: "back", source: "gmail", account: "עדו", counts: { added: 0 }, note: "השלמה (6 עד עכשיו)" }),
      at("2026-12-03T06:00:00Z", { id: "off", result: "off" }),
    ];
    const days = buildDays(runs, NOW);
    expect(days.map((d) => d.label)).toEqual(["היום", "אתמול"]);
    const today = days[0].rows;
    expect(today[0]).toMatchObject({ kind: "run", id: "news", time: "20:36", title: "רייזאפ · עדו", text: "3 חדשות", manual: true, inboxHref: "/expenses/inbox?from=%2Fsettings%2Fsyncs", details: [] });
    expect(today[1]).toMatchObject({ kind: "quiet", text: "3 עדכונים בלי חדש" });
    expect(today[2]).toEqual({
      kind: "failure",
      id: "g1",
      title: "מייל · דפנה",
      text: "מנותק · 18:30–19:30 (2 ניסיונות)",
      open: true,
      hint: "צריך לחבר מחדש את המייל של דפנה",
      href: "",
      linkText: "",
    });
    expect(today).toHaveLength(3);
    const yesterday = days[1].rows;
    expect(yesterday[0]).toMatchObject({ kind: "failure", id: "old1", open: false, hint: "", text: "צריך טוקן חדש · 11:00–12:00 (2 ניסיונות)" });
    expect(yesterday[1]).toMatchObject({ kind: "quiet", text: "עדכון אחד בלי חדש" });
    expect(yesterday[2]).toMatchObject({ kind: "run", title: "מייל · עדו", text: "", note: "קריאת 60 ימים אחורה · 6 מיילים" });
    expect(yesterday[3]).toMatchObject({ kind: "run", text: "כבוי", inboxHref: "" });
  });
  it("an open RiseUp streak says where to fix it", () => {
    const [day] = buildDays([at("2026-12-04T19:00:00Z", { result: "expired" })], NOW);
    expect(day.rows[0]).toMatchObject({ hint: "צריך טוקן חדש ברייזאפ", href: "/settings/riseup", linkText: "לרייזאפ" });
  });
  it("a streak over two days sits on its newest day, with both ends", () => {
    const [day] = buildDays(
      [at("2026-12-04T05:00:00Z", { result: "error" }), at("2026-12-03T20:00:00Z", { result: "error" })],
      NOW,
    );
    expect(day.rows).toHaveLength(1);
    expect(day.rows[0]).toMatchObject({ text: "תקלה · אתמול 22:00–07:00 (2 ניסיונות)" });
  });
  it("attaches details to a run", () => {
    const r = at("2026-12-04T19:00:00Z", { id: "x", counts: { added: 1 } });
    const detail = { key: "k", title: "t", meta: "", notes: [], href: "", linkText: "" };
    const [day] = buildDays([r], NOW, new Map([["x", [detail]]]));
    expect(day.rows[0]).toMatchObject({ details: [detail] });
  });
  it.each([
    ["some row still pending", [{ linkText: "לאישור מהבנק" }, { linkText: "להוצאה" }], 5, true],
    ["all rows approved", [{ linkText: "להוצאה" }, { linkText: "" }], 5, false],
    ["old run, inbox not empty", [], 2, true],
    ["old run, inbox empty", [], 0, false],
  ])("inbox link: %s", (_n, rows, pendingTotal, shown) => {
    const r = at("2026-12-04T19:00:00Z", { id: "x", counts: { added: 2 } });
    const det = rows.map((d, i) => ({ key: `k${i}`, title: "t", meta: "", notes: [], href: "", ...d }));
    const [day] = buildDays([r], NOW, new Map([["x", det]]), pendingTotal);
    expect(day.rows[0]).toMatchObject({ inboxHref: shown ? expect.stringContaining("/expenses/inbox") : "" });
  });
  it("hasPending is false when nothing was added", () => {
    expect(hasPending({ counts: { added: 0 } }, undefined, 9)).toBe(false);
  });
  it("nothing to show", () => {
    expect(buildDays([], NOW)).toEqual([]);
  });
});

const tx = (over: Partial<BankTransaction> = {}): BankTransaction => ({
  id: "t1",
  date: "2026-12-03",
  businessName: "שופרסל",
  amount: 7777,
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

describe("loadHistoryView", () => {
  async function seed() {
    const db = createMemoryDb();
    const repo = db.repo<SyncRun>("sync-runs");
    const add = (over: Partial<SyncRun>) => repo.create({ ...run(over), id: undefined } as never);
    await db.repo<BankTransaction>("bank-transactions").set("t1", tx() as never);
    await add({ account: "דפנה", source: "gmail", finishedAt: "2026-12-04T19:30:00Z", result: "expired" });
    await add({ account: "עדו", source: "gmail", finishedAt: "2026-12-04T19:20:00Z" });
    await add({
      account: "עדו",
      source: "riseup",
      finishedAt: "2026-12-04T19:10:00Z",
      counts: { added: 1 },
      items: [{ kind: "bank", id: "t1", business: "שופרסל", amount: 7777, date: "2026-12-03", category: "מכולת", duplicate: false, change: "new" }],
    });
    await add({ account: "", source: "riseup", finishedAt: "2026-12-04T19:00:00Z" });
    return db;
  }
  it("lists connections, days and people, and opens a run with its refs", async () => {
    const view = await loadHistoryView(await seed(), {}, NOW);
    expect(view.filter).toBe("");
    expect(view.person).toBe("");
    expect(view.people).toEqual(["דפנה", "עדו"].sort((a, b) => a.localeCompare(b, "he")));
    expect(view.connections.map((c) => c.title)).toEqual(["מייל · דפנה", "מייל · עדו", "רייזאפ · עדו"]);
    const rows = view.days[0].rows;
    expect(rows.find((r) => r.kind === "run")).toMatchObject({
      details: [expect.objectContaining({ key: "t1", title: "שופרסל", href: "/expenses/inbox#tx-t1" })],
    });
  });
  it("filters by source and person", async () => {
    const db = await seed();
    const gmail = await loadHistoryView(db, { source: "gmail" }, NOW);
    expect(gmail.filter).toBe("gmail");
    expect(gmail.connections.map((c) => c.title)).toEqual(["מייל · דפנה", "מייל · עדו"]);
    const ado = await loadHistoryView(db, { source: "gmail", person: "עדו" }, NOW);
    expect(ado.person).toBe("עדו");
    expect(ado.connections.map((c) => c.title)).toEqual(["מייל · עדו"]);
    expect((await loadHistoryView(db, { person: "—" }, NOW)).connections).toHaveLength(3);
    expect((await loadHistoryView(db, { person: "nobody" }, NOW)).connections).toHaveLength(3);
  });
  it("shows the owner's current name, also on old runs", async () => {
    const db = createMemoryDb();
    await db.repo("users").set("a@x.com", { name: "Edo Z", displayName: "עידו" });
    await db.repo<SyncRun>("sync-runs").create({ ...run({ account: "עדו", source: "riseup", finishedAt: "2026-12-04T19:10:00Z" }), owner: "a@x.com", id: undefined } as never);
    const view = await loadHistoryView(db, {}, NOW);
    expect(view.connections.map((c) => c.title)).toEqual(["רייזאפ · עידו"]);
    expect(view.people).toEqual(["עידו"]);
  });
  describe("one row per person", () => {
    const users = [
      { id: "a@x.com", name: "Edo Z", displayName: "עידו" },
      { id: "b@x.com", name: "Dafna Q" },
    ];
    async function base(gmail: string[]) {
      const db = createMemoryDb();
      for (const u of users) await db.repo("users").set(u.id, u as never);
      for (const id of gmail) await db.repo("gmail-accounts").set(id, { token: "t", gmail: id, status: "ok", seen: [], connectedAt: "x" } as never);
      return db;
    }
    const add = (db: ReturnType<typeof createMemoryDb>, over: Partial<SyncRun>) =>
      db.repo<SyncRun>("sync-runs").create({ ...run(over), id: undefined } as never);
    it("an old name and a new owned run make one gmail row with the current name", async () => {
      const db = await base(["a@x.com", "b@x.com"]);
      await add(db, { source: "gmail", account: "Edo", finishedAt: "2026-12-04T18:00:00Z" });
      await add(db, { source: "gmail", account: "Edo Z", finishedAt: "2026-12-04T17:00:00Z" });
      await add(db, { source: "gmail", account: "עידו", finishedAt: "2026-12-04T16:00:00Z" });
      await add(db, { source: "gmail", account: "x", owner: "a@x.com", finishedAt: "2026-12-04T19:00:00Z" });
      const view = await loadHistoryView(db, {}, NOW);
      expect(view.connections.map((c) => c.title)).toEqual(["מייל · עידו"]);
      expect(view.people).toEqual(["עידו"]);
    });
    it("an old riseup name and a new riseup run make one row", async () => {
      const db = await base([]);
      await db.repo("settings").set("riseup-account", { owner: "a@x.com" } as never);
      await add(db, { account: "עדו", finishedAt: "2026-12-04T18:00:00Z" });
      await add(db, { account: "", finishedAt: "2026-12-04T17:00:00Z" });
      await add(db, { account: "x", owner: "a@x.com", finishedAt: "2026-12-04T19:00:00Z" });
      expect((await loadHistoryView(db, {}, NOW)).connections.map((c) => c.title)).toEqual(["רייזאפ · עידו"]);
    });
    it("an unknown old name stays separate when there are two gmail accounts", async () => {
      const db = await base(["a@x.com", "b@x.com"]);
      await add(db, { source: "gmail", account: "Edo", finishedAt: "2026-12-04T18:00:00Z" });
      await add(db, { source: "gmail", account: "מישהו", finishedAt: "2026-12-04T17:00:00Z" });
      const view = await loadHistoryView(db, {}, NOW);
      expect(view.connections.map((c) => c.title)).toEqual(["מייל · מישהו", "מייל · עידו"]);
    });
    it("an unknown old name folds into the only connected gmail account", async () => {
      const db = await base(["b@x.com"]);
      await add(db, { source: "gmail", account: "מישהו", finishedAt: "2026-12-04T17:00:00Z" });
      await add(db, { source: "gmail", account: "", finishedAt: "2026-12-04T16:00:00Z" });
      const view = await loadHistoryView(db, {}, NOW);
      expect(view.connections.map((c) => c.title)).toEqual(["מייל · Dafna"]);
    });
    it("a name shared by two people is not guessed", () => {
      const two = [
        { id: "a@x.com", name: "Edo A" },
        { id: "b@x.com", name: "Edo B" },
      ];
      const ctx = { users: two, gmailAccounts: ["a@x.com", "b@x.com"], riseupOwner: "" };
      expect(ownerOf({ source: "gmail", account: "Edo", owner: undefined }, ctx)).toBe("");
      expect(ownerOf({ source: "gmail", account: "Edo A", owner: undefined }, ctx)).toBe("a@x.com");
    });
  });
  it("works without a query or now, and when empty", async () => {
    const view = await loadHistoryView(createMemoryDb());
    expect(view.days).toEqual([]);
    expect(view.connections).toEqual([]);
  });
  it("parses the query", () => {
    expect(parseFilter("gmail")).toBe("gmail");
    expect(parseFilter("x")).toBe("");
    expect(parseFilter(undefined)).toBe("");
    expect(parsePerson("דפנה", ["דפנה"])).toBe("דפנה");
    expect(parsePerson("x", ["דפנה"])).toBe("");
    expect(parsePerson(undefined, ["דפנה"])).toBe("");
  });
});

describe("settleGmail", () => {
  const failed = (over: Partial<SyncRun> = {}): SyncRun =>
    run({ source: "gmail", finishedAt: "2026-12-04T07:15:00Z", result: "expired", account: "עדו", owner: "edo@x.com", ...over });
  const conns = (runs: SyncRun[]) => buildConnections(runs, NOW);
  const acct = (over: Partial<AccountState> = {}): AccountState => ({ id: "edo@x.com", status: "ok", connectedAt: "2026-12-04T08:00:00Z", ...over });

  it.each([
    ["reconnected after the last failure", acct(), "healthy"],
    ["still needs reconnect", acct({ status: "reauth" }), "failing"],
    ["connected before the last failure", acct({ connectedAt: "2026-12-04T06:00:00Z" }), "failing"],
    ["account removed", undefined, "gone"],
  ])("%s", (_n, account, want) => {
    const out = settleGmail(conns([failed()]), account ? [account] : [], NOW);
    if (want === "gone") {
      expect(out).toEqual([]);
    } else {
      expect(out).toHaveLength(1);
      expect(out[0].failed).toBe(want === "failing");
      expect(!!out[0].streak).toBe(want === "failing");
    }
  });
  it("keeps riseup, healthy lines and runs without an owner", () => {
    const riseup = failed({ source: "riseup" });
    const noOwner = failed({ owner: "", account: "דפנה" });
    const ok = failed({ result: "ok", account: "נועה", owner: "n@x.com" });
    expect(settleGmail(conns([riseup, noOwner, ok]), [], NOW)).toHaveLength(3);
  });
});
