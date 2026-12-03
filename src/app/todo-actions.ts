"use server";

import { revalidatePath } from "next/cache";
import { findSection } from "@/lib/sections";
import { addTodo, deleteTodo, setTodoDone } from "@/lib/todos";

function todoSlug(form: FormData): string | undefined {
  const slug = String(form.get("section") ?? "");
  return findSection(slug)?.todo ? slug : undefined;
}

export async function addTodoAction(form: FormData) {
  const slug = todoSlug(form);
  if (!slug) return;
  await addTodo(slug, form.get("text"));
  revalidatePath(`/${slug}`);
}

export async function toggleTodoAction(form: FormData) {
  const slug = todoSlug(form);
  if (!slug) return;
  await setTodoDone(slug, String(form.get("id")), form.get("done") === "true");
  revalidatePath(`/${slug}`);
}

export async function deleteTodoAction(form: FormData) {
  const slug = todoSlug(form);
  if (!slug) return;
  await deleteTodo(slug, String(form.get("id")));
  revalidatePath(`/${slug}`);
}
