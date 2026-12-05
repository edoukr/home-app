import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.fn();
const deleteExpense = vi.fn();
const redirect = vi.fn((url: string, type?: string) => {
  throw new Error(`REDIRECT:${url}:${type ?? "push"}`);
});

vi.mock("@/auth", () => ({ auth: () => auth() }));
vi.mock("next/navigation", () => ({
  redirect: (u: string, t?: string) => redirect(u, t),
  RedirectType: { push: "push", replace: "replace" },
}));
vi.mock("@/lib/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/expenses", () => ({ deleteExpense: (...a: unknown[]) => deleteExpense(...a) }));

import { deleteExpenseAction } from "./actions";

const form = (id: string) => {
  const f = new FormData();
  f.set("id", id);
  return f;
};

describe("deleteExpenseAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("redirects to /login and does not delete without a session", async () => {
    auth.mockResolvedValue(null);
    await expect(deleteExpenseAction(form("e1"))).rejects.toThrow("REDIRECT:/login:push");
    expect(deleteExpense).not.toHaveBeenCalled();
  });

  it("deletes and returns to /expenses when signed in", async () => {
    auth.mockResolvedValue({ user: { email: "a@b.c" } });
    await expect(deleteExpenseAction(form("e1"))).rejects.toThrow("REDIRECT:/expenses:replace");
    expect(deleteExpense).toHaveBeenCalledWith({}, "e1", "a@b.c");
  });
});
