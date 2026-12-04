import Link from "next/link";
import { DEFAULT_STATUS, STATUSES } from "@/lib/projects";
import { ProjectForm } from "../project-form";

export default function NewProjectPage() {
  return (
    <main>
      <Link href="/projects" className="back">→ פרויקטים</Link>
      <header className="room-header" data-paint="sky">
        <h1>פרויקט חדש</h1>
      </header>
      <ProjectForm
        statuses={STATUSES}
        initial={{ name: "", status: DEFAULT_STATUS, note: "" }}
        cancelHref="/projects"
      />
    </main>
  );
}
