import { beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "@/lib/db";
import {
  MAX_TODO_LENGTH,
  addTodo,
  cleanTodoText,
  deleteTodo,
  listTodos,
  setTodoDone,
  sortTodos,
  type Todo,
} from "./todos";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const t = (id: string, done: boolean, createdAt: number): Todo => ({ id, section: "s", text: id, done, createdAt });

describe("sortTodos", () => {
  it("puts open first, then done, oldest first in each group", () => {
    const sorted = sortTodos([t("d1", true, 1), t("o2", false, 3), t("o1", false, 2), t("d0", true, 0)]);
    expect(sorted.map((x) => x.id)).toEqual(["o1", "o2", "d0", "d1"]);
  });
});

describe("cleanTodoText", () => {
  it("trims, caps length, and rejects empty or non-strings", () => {
    expect(cleanTodoText("  hi ")).toBe("hi");
    expect(cleanTodoText("   ")).toBeUndefined();
    expect(cleanTodoText(null)).toBeUndefined();
    expect(cleanTodoText("x".repeat(MAX_TODO_LENGTH + 5))).toHaveLength(MAX_TODO_LENGTH);
  });
});

describe("todos", () => {
  it("adds and lists per section", async () => {
    await addTodo("a", "one", 1);
    await addTodo("b", "two", 2);
    expect((await listTodos("a")).map((x) => x.text)).toEqual(["one"]);
  });

  it("uses the current time by default", async () => {
    const todo = await addTodo("a", "now");
    expect(todo?.createdAt).toBeGreaterThan(0);
  });

  it("ignores empty text", async () => {
    expect(await addTodo("a", " ")).toBeUndefined();
    expect(await listTodos("a")).toEqual([]);
  });

  it("checks, unchecks and moves checked items to the bottom", async () => {
    const first = await addTodo("a", "first", 1);
    await addTodo("a", "second", 2);
    await setTodoDone("a", first!.id, true);
    expect((await listTodos("a")).map((x) => x.text)).toEqual(["second", "first"]);
    await setTodoDone("a", first!.id, false);
    expect((await listTodos("a")).map((x) => x.text)).toEqual(["first", "second"]);
  });

  it("deletes", async () => {
    const x = await addTodo("a", "x", 1);
    await deleteTodo("a", x!.id);
    expect(await listTodos("a")).toEqual([]);
  });

  it("does not touch items of another section or missing ids", async () => {
    const x = await addTodo("a", "x", 1);
    await setTodoDone("b", x!.id, true);
    await deleteTodo("b", x!.id);
    await setTodoDone("a", "missing", true);
    await deleteTodo("a", "missing");
    const [item] = await listTodos("a");
    expect(item.done).toBe(false);
  });
});
