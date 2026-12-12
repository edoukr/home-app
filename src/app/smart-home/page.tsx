import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { safeFrom } from "@/lib/nav";
import { FAILURE_TEXT, loadSmartHome } from "@/lib/smart-home";
import { VoiceCapture } from "../capture/voice-capture";
import { SmartHome } from "./smart-home";

export default async function SmartHomePage(props: PageProps<"/smart-home">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const result = await loadSmartHome();

  return (
    <main>
      <BackLink href="/" from={from} />
      <header className="room-header" data-paint="lilac">
        <h1>בית חכם</h1>
        <p>מכשירים · תרחישים</p>
      </header>
      {result.ok && <VoiceCapture open hint="לחצו ותגידו מה להדליק, לכבות או לכוון" />}
      {result.ok ? (
        <SmartHome initial={result.view} />
      ) : (
        <div className="empty" data-testid="ha-off">
          <strong>{FAILURE_TEXT[result.reason].title}</strong>
          {FAILURE_TEXT[result.reason].hint}
        </div>
      )}
    </main>
  );
}
