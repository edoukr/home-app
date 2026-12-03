import { getDb } from "@/lib/db";
import type { Repo } from "@/lib/db";

export type Todo = {
  id: string;
  section: string;
  text: string;
  done: boolean;
  createdAt: number;
};

export const MAX_TODO_LENGTH = 200;

const COLLECTION = "todos";

function repo(): Repo<Todo> {
  return getDb().repo<Todo>(COLLECTION);
}

/** Open items first (oldest first), checked items at the bottom. */
export function sortTodos(todos: readonly Todo[]): Todo[] {
  return [...todos].sort((a, b) => Number(a.done) - Number(b.done) || a.createdAt - b.createdAt);
}

/** Trim and validate user text. Returns undefined when empty. */
export function cleanTodoText(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const text = input.trim().slice(0, MAX_TODO_LENGTH);
  return text || undefined;
}

export async function listTodos(section: string): Promise<Todo[]> {
  // Filter only: sorting in memory avoids needing a composite Firestore index.
  return sortTodos(await repo().list({ where: [{ field: "section", op: "==", value: section }] }));
}

export async function addTodo(section: string, input: unknown, now: number = Date.now()): Promise<Todo | undefined> {
  const text = cleanTodoText(input);
  if (!text) return undefined;
  return repo().create({ section, text, done: false, createdAt: now });
}

/** Only touches an item that belongs to the given section. */
export async function setTodoDone(section: string, id: string, done: boolean): Promise<void> {
  const todo = await repo().get(id);
  if (todo?.section === section) await repo().update(id, { done });
}

export async function deleteTodo(section: string, id: string): Promise<void> {
  const todo = await repo().get(id);
  if (todo?.section === section) await repo().delete(id);
}
