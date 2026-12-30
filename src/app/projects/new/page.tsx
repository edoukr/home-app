import { BackLink } from "@/app/back-link";
import { CREATE_STATUSES, DEFAULT_STATUS } from "@/lib/projects";
import { ProjectForm } from "../project-form";

export const metadata = { title: "פרויקט חדש" };

// The layout reads the session (for the feedback button), so this page can't be prerendered.
export const dynamic = "force-dynamic";

export default function NewProjectPage() {
  return (
    <main>
      <BackLink href="/projects" />
      <header className="room-header" data-paint="rose">
        <h1>פרויקט חדש</h1>
      </header>
      <ProjectForm
        statuses={CREATE_STATUSES}
        initial={{ name: "", status: DEFAULT_STATUS, note: "", budget: "" }}
        cancelHref="/projects"
      />
    </main>
  );
}
