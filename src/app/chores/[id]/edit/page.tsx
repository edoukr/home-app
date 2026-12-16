import { BackLink } from "@/app/back-link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { daysOf, getChore, isFixed } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { safeFrom } from "@/lib/nav";
import { deleteChoreAction } from "../../actions";
import { ChoreForm } from "../../chore-form";

export default async function EditChorePage({ params, searchParams }: PageProps<"/chores/[id]/edit">) {
  await connection();
  const { id } = await params;
  const from = safeFrom((await searchParams).from);
  const chore = await getChore(getDb(), id);
  if (!chore) notFound();

  return (
    <main>
      <BackLink href="/chores/all" from={from} />
      <header className="room-header" data-paint="rose">
        <h1>עריכת מטלה</h1>
      </header>
      <ChoreForm
        id={chore.id}
        from={from}
        backHref="/chores/all"
        initial={{
          name: chore.name,
          intervalDays: String(chore.intervalDays),
          effort: chore.effort,
          minutes: chore.minutes ? String(chore.minutes) : "",
          ...(isFixed(chore) ? { weekday: daysOf(chore).join(",") } : {}),
        }}
      />
      <div className="chore-delete">
        <form action={deleteChoreAction}>
          <input type="hidden" name="id" value={chore.id} />
          <button type="submit" className="text-button text-button-danger">מחיקת מטלה</button>
        </form>
      </div>
    </main>
  );
}
