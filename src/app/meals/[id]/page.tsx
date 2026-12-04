import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { ConfirmDelete } from "@/app/projects/confirm-delete";
import { getDb } from "@/lib/db";
import { loadMealPage, onListText } from "@/lib/meals";
import { safeFrom, withFrom } from "@/lib/nav";
import { copyDishesAction, deleteMealAction, removeDishAction, toggleIngredientAction } from "../actions";
import { DishForm } from "../dish-form";

export default async function MealPage(props: PageProps<"/meals/[id]">) {
  await connection();
  const { id } = await props.params;
  const from = safeFrom((await props.searchParams).from);
  const page = await loadMealPage(getDb(), id);
  if (!page) notFound();
  const { meal, rows, onList, copyFrom } = page;
  const here = `/meals/${id}`;

  return (
    <main>
      <BackLink href="/meals" from={from} />
      <header className="room-header" data-paint="sage">
        <h1>{meal.name}</h1>
        <p>{page.line}</p>
      </header>
      <p>
        <Link href={withFrom(`${here}/edit`, from ?? here)} className="text-button">עריכה</Link>
      </p>

      <section aria-labelledby="meal-dishes">
        <h2 id="meal-dishes" className="section-title">מנות</h2>
        {meal.dishes.length > 0 && (
          <ul className="inv-list" data-testid="dishes">
            {meal.dishes.map((d) => (
              <li key={d.id} className="meal-dish">
                <div className="meal-dish-head">
                  <h3>{d.name}</h3>
                  <form action={removeDishAction}>
                    <input type="hidden" name="mealId" value={id} />
                    <input type="hidden" name="dishId" value={d.id} />
                    <button type="submit" className="text-button text-button-danger" aria-label={`הסרת המנה ${d.name}`}>הסרה</button>
                  </form>
                </div>
                {d.ingredients.length > 0 && <p className="meal-ingredients">{d.ingredients.join(" · ")}</p>}
              </li>
            ))}
          </ul>
        )}
        <DishForm mealId={id} />
        {copyFrom.length > 0 && (
          <form action={copyDishesAction} className="expense-form" aria-label="העתקת מנות">
            <input type="hidden" name="mealId" value={id} />
            <label className="field">
              <span>מארוחה</span>
              <select name="fromId">
                {copyFrom.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <button type="submit" className="button button-quiet">העתקת מנות מארוחה קודמת</button>
          </form>
        )}
      </section>

      {rows.length > 0 && (
        <section aria-labelledby="meal-shopping">
          <h2 id="meal-shopping" className="section-title">קניות</h2>
          <ul className="inv-list" data-testid="ingredients">
            {rows.map((r) => (
              <li key={r.key} className="meal-ing-row">
                <span className="meal-name">{r.name}</span>
                <form action={toggleIngredientAction}>
                  <input type="hidden" name="mealId" value={id} />
                  <input type="hidden" name="key" value={r.key} />
                  <button
                    type="submit"
                    className="inv-chip"
                    data-testid={`ing-${r.name}`}
                    aria-label={`${r.name}: ${r.status === "have" ? "יש במזווה" : "לקנות"}`}
                  >
                    {r.status === "have" ? "יש במזווה" : "לקנות"}
                  </button>
                </form>
              </li>
            ))}
          </ul>
          {onList > 0 && (
            <Link href={withFrom("/inventory/shopping", here)} className="meal-list-link">
              {onListText(onList)} ←
            </Link>
          )}
        </section>
      )}

      <div className="field">
        <ConfirmDelete action={deleteMealAction} fields={{ id }} label="מחיקת הארוחה" question="למחוק את הארוחה?" />
      </div>
    </main>
  );
}
