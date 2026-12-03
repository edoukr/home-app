import { listTodos, MAX_TODO_LENGTH } from "@/lib/todos";
import { addTodoAction, deleteTodoAction, toggleTodoAction } from "./todo-actions";

/** Shared to-do list for one section. Plain forms: works without client JS. */
export async function TodoList({ section }: { section: string }) {
  const todos = await listTodos(section);
  return (
    <section className="todo" aria-label="רשימת משימות">
      <form action={addTodoAction} className="todo-add">
        <input type="hidden" name="section" value={section} />
        <input
          name="text"
          required
          maxLength={MAX_TODO_LENGTH}
          placeholder="מה צריך לעשות?"
          aria-label="משימה חדשה"
          autoComplete="off"
        />
        <button type="submit">הוספה</button>
      </form>
      {todos.length === 0 ? (
        <p className="todo-empty">אין משימות. הוסיפו את הראשונה.</p>
      ) : (
        <ul className="todo-items">
          {todos.map((todo) => (
            <li key={todo.id} data-done={todo.done}>
              <form action={toggleTodoAction}>
                <input type="hidden" name="section" value={section} />
                <input type="hidden" name="id" value={todo.id} />
                <input type="hidden" name="done" value={String(!todo.done)} />
                <button
                  type="submit"
                  className="todo-check"
                  role="checkbox"
                  aria-checked={todo.done}
                  aria-label={todo.text}
                >
                  {todo.done ? "✓" : ""}
                </button>
              </form>
              <span className="todo-text">{todo.text}</span>
              <form action={deleteTodoAction}>
                <input type="hidden" name="section" value={section} />
                <input type="hidden" name="id" value={todo.id} />
                <button type="submit" className="todo-delete" aria-label={`מחיקה: ${todo.text}`}>
                  ✕
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
