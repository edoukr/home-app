import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { ConfirmDelete } from "@/app/projects/confirm-delete";
import { getDb } from "@/lib/db";
import { loadMealPage, onListText, statusText } from "@/lib/meals";
import { safeFrom, withFrom } from "@/lib/nav";
import { costText, costValue, dishesWithoutPrep, hasHouseDefaults, isOver, taskViews, WHEN_LABELS, WHENS, type Group, type TaskView, type When } from "@/lib/meal-tasks";
import {
  addDishPrepAction,
  addHouseDefaultsAction,
  addTaskAction,
  deleteMealAction,
  removeDishAction,
  removeTaskAction,
  toggleIngredientAction,
  toggleTaskAction,
} from "../actions";
import { CostForm } from "../cost-form";
import { CopyDishesForm } from "../copy-dishes-form";
import { DishForm } from "../dish-form";

/** Prep or house tasks: ticks, a small add form, and what the section needs on top. */
function TaskSection({
  id,
  group,
  title,
  tasks,
  whenDefault,
  children,
}: {
  id: string;
  group: Group;
  title: string;
  tasks: TaskView[];
  whenDefault: When;
  children?: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 className="section-title">{title}</h2>
      {tasks.length > 0 && (
        <ul className="inv-list" data-testid={`tasks-${group}`}>
          {tasks.map((t) => (
            <li key={t.id} className="meal-ing-row">
              <form action={toggleTaskAction}>
                <input type="hidden" name="mealId" value={id} />
                <input type="hidden" name="taskId" value={t.id} />
                <input type="hidden" name="done" value={t.done ? "1" : "0"} />
                <button type="submit" className="chore-done" aria-pressed={t.done} aria-label={`סימון כבוצע: ${t.name}`}>
                  {t.done ? "✓" : ""}
                </button>
              </form>
              <span className="meal-info">
                <span className="meal-name">{t.name}</span>
                <span className="meal-sub">{t.line}</span>
              </span>
              <form action={removeTaskAction}>
                <input type="hidden" name="mealId" value={id} />
                <input type="hidden" name="taskId" value={t.id} />
                <button type="submit" className="remove-x" aria-label={`הסרת ${t.name}`}>×</button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {children}
      <details className="add-more">
        <summary>{`+ ${title === "הבית" ? "משימה בבית" : "הכנה"}`}</summary>
        <form action={addTaskAction} className="expense-form" aria-label={`${title}: משימה חדשה`}>
          <input type="hidden" name="mealId" value={id} />
          <input type="hidden" name="group" value={group} />
          <label className="field">
            <span>משימה</span>
            <input name="name" autoComplete="off" required maxLength={80} />
          </label>
          <label className="field">
            <span>מתי</span>
            <select name="when" defaultValue={whenDefault}>
              {WHENS.map((w) => <option key={w} value={w}>{WHEN_LABELS[w]}</option>)}
            </select>
          </label>
          <button type="submit" className="button button-quiet">הוספה</button>
        </form>
      </details>
    </section>
  );
}

export default async function MealPage(props: PageProps<"/meals/[id]">) {
  await connection();
  const { id } = await props.params;
  const from = safeFrom((await props.searchParams).from);
  const page = await loadMealPage(getDb(), id);
  if (!page) notFound();
  const { meal, rows, onList, copyFrom } = page;
  const here = `/meals/${id}`;
  const over = isOver(meal, new Date());

  return (
    <main>
      <BackLink href="/meals" from={from} />
      <header className="room-header" data-paint="sage">
        <h1>{meal.name}</h1>
        <p className="meal-band">
          <span>{page.line}</span>
          <Link href={withFrom(`${here}/edit`, from ? withFrom(here, from) : here)} className="text-button">עריכה ←</Link>
        </p>
      </header>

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
        <DishForm mealId={id} open={meal.dishes.length === 0} />
        {copyFrom.length > 0 && (
          <CopyDishesForm mealId={id} meals={copyFrom} />
        )}
      </section>

      {rows.length > 0 && (
        <section aria-labelledby="meal-shopping">
          <h2 id="meal-shopping" className="section-title">קניות</h2>
          <ul className="inv-list" data-testid="ingredients">
            {rows.map((r) => (
              <li key={r.key} className="meal-ing-row">
                <span className="meal-name">
                  {r.name}
                  {r.pantry && <span className="inv-sub" data-testid={`pantry-${r.name}`}> · {r.pantry}</span>}
                </span>
                <form action={toggleIngredientAction}>
                  <input type="hidden" name="mealId" value={id} />
                  <input type="hidden" name="key" value={r.key} />
                  <button
                    type="submit"
                    className={r.status === "buy" ? "inv-chip inv-chip-low" : "inv-chip"}
                    data-testid={`ing-${r.name}`}
                    aria-label={`${r.name}: ${statusText(r)}`}
                  >
                    {statusText(r)}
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

      <TaskSection id={id} group="prep" title="הכנות" tasks={taskViews(meal, "prep")} whenDefault="dayBefore">
        {dishesWithoutPrep(meal).length > 0 && (
          <>
          <span className="field-hint" id="prep-label">הכנה למנה:</span>
          <div className="chips" role="group" aria-labelledby="prep-label">
            {dishesWithoutPrep(meal).map((d) => (
              <form key={d.id} action={addDishPrepAction}>
                <input type="hidden" name="mealId" value={id} />
                <input type="hidden" name="dishId" value={d.id} />
                <button type="submit" className="inv-chip" aria-label={`הכנה למנה ${d.name}`}>{d.name}</button>
              </form>
            ))}
          </div>
          </>
        )}
      </TaskSection>

      <TaskSection id={id} group="house" title="הבית" tasks={taskViews(meal, "house")} whenDefault="dayBefore">
        <form action={addHouseDefaultsAction}>
          <input type="hidden" name="mealId" value={id} />
          <button type="submit" className="button button-quiet">הוספת משימות הבית הרגילות</button>
          {!hasHouseDefaults(taskViews(meal, "house")) && <p className="field-hint">שירותים, שואב אבק, שולחן, מגבות</p>}
        </form>
      </TaskSection>

      {over && (
        <section aria-labelledby="meal-after">
          <h2 id="meal-after" className="section-title">אחרי</h2>
          {meal.cost ? <p data-testid="meal-cost">{costText(meal)}</p> : null}
          <CostForm mealId={id} value={costValue(meal)} />
        </section>
      )}

      <div className="field">
        <ConfirmDelete action={deleteMealAction} fields={{ id }} label="מחיקת הארוחה" question="למחוק את הארוחה?" />
      </div>
    </main>
  );
}
