import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { RoomTabs } from "@/app/room-tabs";
import { safeFrom } from "@/lib/nav";
import { FAILURE_TEXT, loadSmartHome } from "@/lib/smart-home";
import { TodoList } from "../todo-list";
import { VoiceCapture } from "../capture/voice-capture";
import { SmartHome } from "./smart-home";

export default async function SmartHomePage(props: PageProps<"/smart-home">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const result = await loadSmartHome();

  return (
    <main>
      <BackLink href="/projects" from={from} />
      <header className="room-header" data-paint="sky">
        <h1>סדנה</h1>
        <p>בית חכם: אורות · מזגנים · אוטומציות</p>
      </header>
      <RoomTabs room="workshop" current="smart-home" />
      {result.ok && <VoiceCapture open hint="לחצו ותגידו מה להדליק, לכבות או לכוון" />}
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
