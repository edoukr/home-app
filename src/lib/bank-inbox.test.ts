import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Expense } from "@/lib/expenses";
import {
  agorotText,
  approveAll,
  approveIgnored,
  approveTransaction,
  defaultPayer,
  loadAccountPayers,
  listAccountRows,
  saveAccountPayers,
  rememberPayer,
  countHeld,
  countPending,
  ignoreTransaction,
  ignoreMany,
  unignoreMany,
  parseChoices,
  parsePickedIds,
  pickedText,
  MAX_PICKED,
  unignoreTransaction,
  getTransaction,
  listPending,
  pendingText,
  groupByDay,
  toInboxRow,
} from "./bank-inbox";
import type { BankTransaction } from "./riseup";

const NOW = new Date("2026-12-04T10:00:00Z");
let db: ReturnType<typeof createMemoryDb>;

function tx(over: Partial<BankTransaction> = {}): Omit<BankTransaction, "id"> {
  return {
    date: "2026-12-03",
    businessName: "שופרסל",
    amount: 12350,
    categoryLabel: "סופר",
    category: "מכולת",
    installment: "",
    accountNickname: "",
    status: "pending",
    likelyDuplicate: false,
    expenseId: "",
    syncedAt: "",
    ...over,
  };
}

beforeEach(() => {
  db = createMemoryDb();
});

describe("listing", () => {
  it("lists pending only, newest first", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx({ date: "2026-12-01" }));
    await repo.set("b", tx({ date: "2026-12-03" }));
    await repo.set("c", tx({ date: "2026-12-03" }));
    await repo.set("d", tx({ status: "ignored" }));
    expect((await listPending(db)).map((t) => t.id)).toEqual(["b", "c", "a"]);
    expect(await countPending(db)).toBe(3);
  });
  it("texts", () => {
    expect(pendingText(3)).toBe("3 לאישור מהבנק");
    expect(agorotText(12350)).toBe("123.50");
    expect(agorotText(5)).toBe("0.05");
  });
  it("row shows Hebrew copy", () => {
    const row = toInboxRow({ id: "a", ...tx({ installment: "2/6", likelyDuplicate: true }) }, "2026-12-04");
    expect(row).toEqual({
      id: "a",
      business: "שופרסל",
      amount: "₪123.50",
      date: "אתמול",
      category: "מכולת",
      installment: "תשלום 2/6",
      duplicate: true,
      account: "",
      businessKey: "שופרסל",
      receipt: "",
    });
    expect(toInboxRow({ id: "b", ...tx({ businessName: "" }) }, "2026-12-04")).toMatchObject({
      business: "ללא שם",
      installment: "",
      duplicate: false,
    });
  });
});

describe("groupByDay", () => {
  it("groups rows by day, keeping order", () => {
    const r = (id: string, date: string) => toInboxRow({ id, ...tx({ date }) }, "2026-12-04");
    const days = groupByDay([r("a", "2026-12-03"), r("b", "2026-12-01"), r("c", "2026-12-03")]);
    expect(days.map((d) => [d.date, d.rows.map((x) => x.id)])).toEqual([
      ["אתמול", ["a", "c"]],
      [days[1].date, ["b"]],
    ]);
    expect(groupByDay([])).toEqual([]);
  });
});

describe("approve / ignore", () => {
  it("approve makes an expense paid by the approver and marks it", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx());
    expect(await approveTransaction(db, "a", "me@x.com", "רכב", NOW)).toBe("ok");
    const expenses = await db.repo<Expense>("expenses").list();
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({ amount: 12350, category: "רכב", note: "שופרסל", date: "2026-12-03", paidBy: "me@x.com" });
    expect(await repo.get("a")).toMatchObject({ status: "approved", expenseId: expenses[0].id });
  });
  it("tags the expense as riseup, gmail when a receipt email matched it, receipt when a receipt photo joined it", async () => {
    await db.repo<BankTransaction>("bank-transactions").set("a", tx());
    await db.repo<BankTransaction>("bank-transactions").set("b", tx());
    await db.repo<BankTransaction>("bank-transactions").set("c", tx());
    await db.repo("receipts").create({ txId: "b" });
    await db.repo("photo-receipts").create({ txId: "c" });
    await approveTransaction(db, "a", "me", undefined, NOW);
    await approveTransaction(db, "b", "me", undefined, NOW);
    await approveTransaction(db, "c", "me", undefined, NOW);
    expect((await db.repo<Expense>("expenses").list()).map((e) => e.source)).toEqual(["riseup", "gmail", "receipt"]);
  });
  it("uses the guessed category when none or a bad one is given", async () => {
    await db.repo<BankTransaction>("bank-transactions").set("a", tx());
    await db.repo<BankTransaction>("bank-transactions").set("b", tx());
    await approveTransaction(db, "a", "me", undefined, NOW);
    await approveTransaction(db, "b", "me", "nope", NOW);
    expect((await db.repo<Expense>("expenses").list()).map((e) => e.category)).toEqual(["מכולת", "מכולת"]);
  });
  it("a second approve does nothing", async () => {
    await db.repo<BankTransaction>("bank-transactions").set("a", tx());
    expect(await approveTransaction(db, "a", "me", undefined, NOW)).toBe("ok");
    expect(await approveTransaction(db, "a", "me", undefined, NOW)).toBe("missing");
    expect(await db.repo<Expense>("expenses").list()).toHaveLength(1);
    expect(await approveTransaction(db, "zzz", "me")).toBe("missing");
  });
  it("goes back to pending when the expense is not valid", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx({ businessName: "x".repeat(300) }));
    expect(await approveTransaction(db, "a", "me", undefined, NOW)).toBe("invalid");
    expect((await repo.get("a"))?.status).toBe("pending");
    expect(await db.repo<Expense>("expenses").list()).toHaveLength(0);
  });
  it("ignore marks it and creates nothing", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx());
    expect(await ignoreTransaction(db, "a")).toBe("ok");
    expect(await ignoreTransaction(db, "a")).toBe("missing");
    expect((await repo.get("a"))?.status).toBe("ignored");
    expect(await db.repo<Expense>("expenses").list()).toHaveLength(0);
  });
  it("approveIgnored adds an ignored row as an expense, once", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx());
    expect(await approveIgnored(db, "a", "x@y.z", "בית", NOW)).toBe("missing");
    await ignoreTransaction(db, "a");
    expect(await approveIgnored(db, "a", "x@y.z", "בית", NOW)).toBe("ok");
    expect((await repo.get("a"))?.status).toBe("approved");
    expect(await db.repo<Expense>("expenses").list()).toHaveLength(1);
    expect(await approveIgnored(db, "a", "x@y.z", "בית", NOW)).toBe("missing");
  });
  it("unignore puts an ignored one back to pending, once", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx());
    expect(await unignoreTransaction(db, "a")).toBe("missing");
    expect((await repo.get("a"))?.status).toBe("pending");
    await ignoreTransaction(db, "a");
    expect(await unignoreTransaction(db, "a")).toBe("ok");
    expect((await repo.get("a"))?.status).toBe("pending");
    expect(await unignoreTransaction(db, "none")).toBe("missing");
    expect((await getTransaction(db, "a"))?.id).toBe("a");
    expect(await getTransaction(db, "none")).toBeUndefined();
  });
  it("approve all counts only the ones that worked", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx());
    await repo.set("b", tx({ date: "2026-12-02" }));
    await repo.set("bad", tx({ businessName: "x".repeat(300) }));
    expect(await approveAll(db, "me", NOW)).toBe(2);
    expect(await countPending(db)).toBe(1);
    expect(await approveAll(createMemoryDb(), "me")).toBe(0);
  });

  it("approve all leaves 'כנראה כבר נרשם' rows pending (#1640)", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx());
    await repo.set("dup", tx({ likelyDuplicate: true }));
    expect(await countHeld(db)).toBe(1);
    expect(await approveAll(db, "me", NOW)).toBe(1);
    expect((await listPending(db)).map((t) => t.id)).toEqual(["dup"]);
    expect(await countHeld(db)).toBe(1);
    expect(await approveAll(db, "me", NOW)).toBe(0);
    // A person approving that row on its own is still allowed.
    expect(await approveTransaction(db, "dup", "me", undefined, NOW)).toBe("ok");
    expect(await countHeld(db)).toBe(0);
  });

  it("remembers the last payer per account and approve-all uses it", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx({ accountNickname: "ויזה/דפנה" }));
    await repo.set("n", tx({ accountNickname: "" }));
    await rememberPayer(db, "a", "dafna@x.com");
    await rememberPayer(db, "n", "dafna@x.com");
    await rememberPayer(db, "zzz", "dafna@x.com");
    expect(await loadAccountPayers(db)).toEqual({ "ויזה/דפנה": "dafna@x.com" });
    await repo.set("b", tx({ accountNickname: "ויזה/דפנה" }));
    await repo.set("c", tx({ accountNickname: "אחר" }));
    expect(await approveAll(db, "edo@x.com", NOW, ["edo@x.com", "dafna@x.com"])).toBe(4);
    const paid = (await db.repo<Expense>("expenses").list()).map((e) => e.paidBy).sort();
    expect(paid).toEqual(["dafna@x.com", "dafna@x.com", "edo@x.com", "edo@x.com"]);
  });
  it("lists accounts and saves their owners", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx({ accountNickname: "ויזה/דפנה", status: "approved" }));
    await repo.set("b", tx({ accountNickname: "ויזה/דפנה" }));
    await repo.set("c", tx({ accountNickname: "אשראי עדן" }));
    await repo.set("d", tx({ accountNickname: "" }));
    const known = ["edo@x.com", "dafna@x.com"];
    expect((await listAccountRows(db)).map((r) => r.account).sort()).toEqual(["אשראי עדן", "ויזה/דפנה"].sort());
    expect(
      await saveAccountPayers(
        db,
        [
          { account: "ויזה/דפנה", paidBy: "dafna@x.com" },
          { account: "אשראי עדן", paidBy: "stranger@x.com" },
          { account: "לא קיים", paidBy: "edo@x.com" },
        ],
        known,
      ),
    ).toBe(1);
    expect(await loadAccountPayers(db)).toEqual({ "ויזה/דפנה": "dafna@x.com" });
    expect((await listAccountRows(db)).find((r) => r.account === "ויזה/דפנה")?.paidBy).toBe("dafna@x.com");
    expect((await listAccountRows(db)).find((r) => r.account === "אשראי עדן")?.paidBy).toBe("");
    // A saved owner is used when approving.
    expect(await approveAll(db, "edo@x.com", NOW, known)).toBe(3);
    const paid = (await db.repo<Expense>("expenses").list()).map((e) => e.paidBy).sort();
    expect(paid).toEqual(["dafna@x.com", "edo@x.com", "edo@x.com"].sort());
    // An empty choice clears it.
    await saveAccountPayers(db, [{ account: "ויזה/דפנה", paidBy: "" }], known);
    expect(await loadAccountPayers(db)).toEqual({});
  });
  it("default payer falls back to me for unknown or removed people", () => {
    const known = ["me", "she"];
    expect(defaultPayer("v", { v: "she" }, known, "me")).toBe("she");
    expect(defaultPayer("v", { v: "gone" }, known, "me")).toBe("me");
    expect(defaultPayer("w", { v: "she" }, known, "me")).toBe("me");
  });
});

describe("picked rows (#1148)", () => {
  it("ignores several pending ones once each, and undo brings them all back", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx());
    await repo.set("b", tx({ businessName: "קפה" }));
    await repo.set("c", tx({ status: "approved" }));
    const ignored = await ignoreMany(db, ["a", "b", "a", "c", "none"]);
    expect(ignored.map((t) => t.id)).toEqual(["a", "b"]);
    expect(ignored[1].businessName).toBe("קפה");
    expect(await countPending(db)).toBe(0);
    expect(await db.repo<Expense>("expenses").list()).toHaveLength(0);
    expect(await unignoreMany(db, ["a", "b", "b", "c", "none"])).toBe(2);
    expect(await countPending(db)).toBe(2);
    expect((await repo.get("c"))?.status).toBe("approved");
  });
  it("counts the picked ones in words", () => {
    expect(pickedText(1)).toBe("נבחרה תנועה אחת");
    expect(pickedText(3)).toBe("נבחרו 3 תנועות");
  });
  it("reads picked ids from a client call, dropping anything odd", () => {
    expect(parsePickedIds("a")).toEqual([]);
    expect(parsePickedIds(["a", "a", "", "x/y", 5, null, "x".repeat(201), "b"])).toEqual(["a", "b"]);
    expect(parsePickedIds(Array.from({ length: MAX_PICKED + 5 }, (_, i) => `t${i}`))).toHaveLength(MAX_PICKED);
  });
  it("reads picked rows from a client call", () => {
    expect(parseChoices({})).toEqual([]);
    expect(
      parseChoices([
        { id: "a", category: "בית", paidBy: "me" },
        { id: "a", category: "אחר", paidBy: "x" },
        { id: "b", category: 3, paidBy: null },
        { id: "a/b", category: "בית", paidBy: "me" },
        null,
        "c",
      ]),
    ).toEqual([
      { id: "a", category: "בית", paidBy: "me" },
      { id: "b", category: "", paidBy: "" },
    ]);
    expect(parseChoices(Array.from({ length: MAX_PICKED + 5 }, (_, i) => ({ id: `t${i}` })))).toHaveLength(MAX_PICKED);
  });
});
