import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { FAILURE_TEXT, loadSmartHome } from "@/lib/smart-home";
import { TodoList } from "../todo-list";
import { SmartHome } from "./smart-home";

export default async function SmartHomePage() {
  await connection();
  const result = await loadSmartHome();

  return (
    <main>
      <BackLink href="/projects" />
      <header className="room-header" data-paint="sky">
        <h1>בית חכם</h1>
        <p>אורות · מזגנים · אוטומציות</p>
      </header>
      {result.ok ? (
        <SmartHome initial={result.view} />
      ) : (
        <div className="empty" data-testid="ha-off">
          <strong>{FAILURE_TEXT[result.reason].title}</strong>
          {FAILURE_TEXT[result.reason].hint}
        </div>
      )}
      <h2 className="section-title">משימות</h2>
      <TodoList section="smart-home" />
    </main>
  );
}
