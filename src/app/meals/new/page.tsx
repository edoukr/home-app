import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { formatDate } from "@/lib/dates";
import { todayIso } from "@/lib/expenses";
import { DEFAULT_GUESTS } from "@/lib/meals";
import { safeFrom } from "@/lib/nav";
import { MealForm } from "../meal-form";

export const metadata = { title: "ארוחה חדשה" };

export default async function NewMealPage(props: PageProps<"/meals/new">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  return (
    <main>
      <BackLink href="/meals" from={from} />
      <header className="room-header" data-paint="sage">
        <h1>ארוחה חדשה</h1>
      </header>
      <MealForm
        initial={{ name: "", date: formatDate(todayIso(new Date())), time: "20:00", guests: String(DEFAULT_GUESTS) }}
        today={todayIso(new Date())}
        cancelHref={from ?? "/meals"}
      />
    </main>
  );
}
