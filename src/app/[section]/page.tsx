import Link from "next/link";
import { notFound } from "next/navigation";
import { findSection } from "@/lib/sections";
import { TodoList } from "../todo-list";

export default async function SectionPage({ params }: PageProps<"/[section]">) {
  const section = findSection((await params).section);
  if (!section) notFound();

  return (
    <main>
      <Link href="/" className="back">→ כל החדרים</Link>
      <header className="room-header" data-paint={section.paint}>
        <h1>{section.title}</h1>
        <p>{section.room}</p>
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
