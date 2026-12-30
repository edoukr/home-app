import { BackLink } from "@/app/back-link";
import { notFound } from "next/navigation";
import { findSection } from "@/lib/sections";
import { TodoList } from "../todo-list";

export const metadata = { title: "חדר" };

export default async function SectionPage({ params }: PageProps<"/[section]">) {
  const section = findSection((await params).section);
  // Only rooms that are not on the floor plan live here (the real rooms have their own pages).
  if (!section?.todo) notFound();

  return (
    <main>
      <BackLink href="/" />
      <header className="room-header" data-paint={section.paint}>
        <h1>{section.title}</h1>
        <p>{section.holds}</p>
      </header>
      {section.todo ? (
        <TodoList section={section.slug} />
      ) : (
        <div className="empty">
          <strong>עוד אין כאן כלום</strong>
          {section.purpose}
        </div>
      )}
    </main>
  );
}
