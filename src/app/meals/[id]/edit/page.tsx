import Link from "next/link";
import { RefreshOnMount } from "@/app/settings/refresh-on-mount";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { getDb } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { getMeal } from "@/lib/meals";
import { safeFrom } from "@/lib/nav";
import { MealForm } from "../../meal-form";

export const metadata = { title: "עריכת ארוחה" };

export default async function EditMealPage(props: PageProps<"/meals/[id]/edit">) {
  await connection();
  const { id } = await props.params;
  const from = safeFrom((await props.searchParams).from);
  const meal = await getMeal(getDb(), id);
  if (!meal) {
    return (
      <main>
        <BackLink href="/meals" from={from} />
        <header className="room-header" data-paint="sage"><h1>הארוחה נמחקה</h1></header>
        <RefreshOnMount />
        <p className="todo-empty" data-testid="meal-gone"><Link href="/meals">לארוחות</Link></p>
      </main>
    );
  }
  return (
    <main>
      <BackLink href={`/meals/${id}`} from={from} />
      <header className="room-header" data-paint="sage">
        <h1>עריכת ארוחה</h1>
      </header>
      <MealForm
        id={id}
        from={from}
        initial={{ name: meal.name, date: formatDate(meal.date), time: meal.time, guests: String(meal.guests) }}
        dishes={meal.dishes.map((d) => ({ name: d.name, ingredients: d.ingredients }))}
        cancelHref={from ?? `/meals/${id}`}
      />
    </main>
  );
}
