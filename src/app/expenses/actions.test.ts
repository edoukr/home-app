import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const deleteExpense = vi.fn();
const untick = vi.fn();
const redirect = vi.fn((url: string, type?: string) => {
  throw new Error(`REDIRECT:${url}:${type ?? "push"}`);
});

vi.mock("@/auth", () => ({ auth: () => auth() }));
vi.mock("next/navigation", () => ({
  redirect: (u: string, t?: string) => redirect(u, t),
  RedirectType: { push: "push", replace: "replace" },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./flash-cookie", () => ({ setFlash: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/expense-flash", async (orig) => ({
  ...(await orig<typeof import("@/lib/expense-flash")>()),
  deletedFlash: (e: unknown) => ({ undo: e }),
  savedFlash: vi.fn(),
}));
vi.mock("@/lib/users", () => ({ allowedPayer: vi.fn(), loadOtherUsers: vi.fn(), resolvePayer: vi.fn() }));
vi.mock("@/lib/projects", () => ({
  untickItemsOfExpense: (...a: unknown[]) => untick(...a),
  retickItemsOfExpense: vi.fn(),
  syncItemsToExpense: vi.fn(),
}));
vi.mock("@/lib/expenses", () => ({ deleteExpense: (...a: unknown[]) => deleteExpense(...a) }));

import { deleteExpenseAction } from "./actions";
import { setFlash } from "./flash-cookie";

const form = (id: string, from?: string) => {
  const f = new FormData();
  f.set("id", id);
  if (from) f.set("from", from);
  return f;
};

describe("deleteExpenseAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("redirects to /login and does not delete without a session", async () => {
    auth.mockResolvedValue(null);
    await expect(deleteExpenseAction(form("e1"))).rejects.toThrow("REDIRECT:/login:push");
    expect(deleteExpense).not.toHaveBeenCalled();
  });

  it("deletes, shows the undo toast and returns to /expenses when signed in", async () => {
    auth.mockResolvedValue({ user: { email: "a@b.c" } });
    deleteExpense.mockResolvedValue({ id: "e1" });
    await expect(deleteExpenseAction(form("e1"))).rejects.toThrow("REDIRECT:/expenses:replace");
    expect(deleteExpense).toHaveBeenCalledWith({}, "e1", "a@b.c");
    expect(setFlash).toHaveBeenCalledWith({ undo: { id: "e1" } });
    expect(untick).toHaveBeenCalledWith({}, "e1");
  });

  it("shows the undo toast on the bills tab, not on a screen without a toast", async () => {
    auth.mockResolvedValue({ user: { email: "a@b.c" } });
    deleteExpense.mockResolvedValue({ id: "e1" });
    await expect(deleteExpenseAction(form("e1", "/expenses/bills"))).rejects.toThrow("REDIRECT:/expenses/bills:replace");
    expect(setFlash).toHaveBeenCalledTimes(1);
    await expect(deleteExpenseAction(form("e1", "/"))).rejects.toThrow("REDIRECT:/:replace");
    expect(setFlash).toHaveBeenCalledTimes(1);
  });

  it("shows no toast when it was already gone", async () => {
    auth.mockResolvedValue({ user: { email: "a@b.c" } });
    deleteExpense.mockResolvedValue(undefined);
    await expect(deleteExpenseAction(form("e1"))).rejects.toThrow("REDIRECT:/expenses:replace");
    expect(setFlash).not.toHaveBeenCalled();
    expect(untick).not.toHaveBeenCalled();
  });
});
