import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { ChoreForm } from "../chore-form";

export const metadata = { title: "מטלה חדשה" };

export default async function NewChorePage({ searchParams }: PageProps<"/chores/new">) {
  const from = safeFrom((await searchParams).from);
  return (
    <main>
      <BackLink href="/chores/all" from={from} />
      <header className="room-header" data-paint="rose">
        <h1>מטלה חדשה</h1>
      </header>
      <ChoreForm initial={{ name: "", intervalDays: "7", effort: "small", minutes: "" }} from={from} backHref="/chores/all" />
    </main>
  );
}
