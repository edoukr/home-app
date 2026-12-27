import { beforeEach, describe, expect, it } from "vitest";
import { businessKey, listPending } from "./bank-inbox";
import { approveChosen, approveKnown, knownChoice, listKnownPending, loadBusinessChoices, rememberBusiness } from "./bank-business";
import { createMemoryDb } from "@/lib/db/memory";
import type { Expense } from "@/lib/expenses";
import type { BankTransaction } from "./riseup";

const NOW = new Date("2026-12-04T10:00:00Z");
const PEOPLE = ["edo@x.com", "dafna@x.com"];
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

describe("business memory", () => {
  it("normalizes names", () => {
    expect(businessKey("  Shufersal   Deal ")).toBe("shufersal deal");
  });

  it("remembers category and payer, ignoring empty names and bad categories", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx());
    await repo.set("blank", tx({ businessName: " " }));
    await rememberBusiness(db, "a", "בית", "dafna@x.com");
    await rememberBusiness(db, "blank", "בית", "dafna@x.com");
    await rememberBusiness(db, "missing", "בית", "dafna@x.com");
    await rememberBusiness(db, "a", "nope", "edo@x.com");
    expect(await loadBusinessChoices(db)).toEqual({ שופרסל: { category: "בית", paidBy: "dafna@x.com" } });
  });

  it("drops stored choices with an unknown category", async () => {
    await db.repo("bank-business-choices").set("x", { category: "old", paidBy: "a" });
    expect(await loadBusinessChoices(db)).toEqual({});
  });

  it("knownChoice needs a key and a payer who is still a person", () => {
    const choices = { a: { category: "בית", paidBy: "dafna@x.com" } };
    expect(knownChoice("a", choices, PEOPLE)).toEqual(choices.a);
    expect(knownChoice("a", choices, ["edo@x.com"])).toBeUndefined();
    expect(knownChoice("b", choices, PEOPLE)).toBeUndefined();
    expect(knownChoice("", { "": choices.a }, PEOPLE)).toBeUndefined();
  });

  it("approves only remembered businesses with their category and payer", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("old", tx({ status: "approved" }));
    await rememberBusiness(db, "old", "בית", "dafna@x.com");
    await repo.set("a", tx({ businessName: "שופרסל  " }));
    await repo.set("b", tx({ businessName: "חדש" }));
    expect((await listKnownPending(db, PEOPLE)).map((t) => t.id)).toEqual(["a"]);
    expect(await approveKnown(db, PEOPLE, NOW)).toBe(1);
    const expenses = await db.repo<Expense>("expenses").list();
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({ category: "בית", paidBy: "dafna@x.com" });
    expect((await listPending(db)).map((t) => t.id)).toEqual(["b"]);
    expect(await approveKnown(db, PEOPLE, NOW)).toBe(0);
  });

  it("leaves 'כנראה כבר נרשם' rows out of the known ones (#1640)", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("old", tx({ status: "approved" }));
    await rememberBusiness(db, "old", "בית", "dafna@x.com");
    await repo.set("a", tx({ businessName: "שופרסל", likelyDuplicate: true }));
    expect(await listKnownPending(db, PEOPLE)).toEqual([]);
    expect(await approveKnown(db, PEOPLE, NOW)).toBe(0);
    expect((await listPending(db)).map((t) => t.id)).toEqual(["a"]);
  });

  it("skips one that cannot be approved", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("old", tx({ status: "approved", businessName: "x".repeat(300) }));
    await rememberBusiness(db, "old", "בית", "edo@x.com");
    await repo.set("bad", tx({ businessName: "x".repeat(300) }));
    expect(await approveKnown(db, PEOPLE, NOW)).toBe(0);
  });
});

describe("approving picked rows (#1148)", () => {
  it("uses each row's category and payer, remembers them, and skips what is gone", async () => {
    const repo = db.repo<BankTransaction>("bank-transactions");
    await repo.set("a", tx({ accountNickname: "ויזה" }));
    await repo.set("b", tx({ businessName: "קפה", date: "2026-11-30" }));
    await repo.set("bad", tx({ businessName: "x".repeat(300) }));
    await repo.set("done", tx({ status: "approved" }));
    const dates = await approveChosen(
      db,
      [
        { id: "a", category: "בית", paidBy: "dafna@x.com" },
        { id: "b", category: "לא קטגוריה", paidBy: "edo@x.com" },
        { id: "bad", category: "בית", paidBy: "edo@x.com" },
        { id: "done", category: "בית", paidBy: "edo@x.com" },
        { id: "none", category: "בית", paidBy: "edo@x.com" },
      ],
      NOW,
    );
    expect(dates).toEqual(["2026-12-03", "2026-11-30"]);
    const expenses = await db.repo<Expense>("expenses").list();
    expect(expenses.map((e) => [e.note, e.category, e.paidBy]).sort()).toEqual([
      ["קפה", "מכולת", "edo@x.com"],
      ["שופרסל", "בית", "dafna@x.com"],
    ]);
    expect((await loadBusinessChoices(db))["שופרסל"]).toEqual({ category: "בית", paidBy: "dafna@x.com" });
    expect((await listPending(db)).map((t) => t.id)).toEqual(["bad"]);
    expect(await approveChosen(db, [])).toEqual([]);
  });
});
