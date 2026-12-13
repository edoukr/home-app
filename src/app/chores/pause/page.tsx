import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { loadPause, pauseEndLabel } from "@/lib/chore-pause";
import { clock, dayOf } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { endPauseAction } from "../actions";
import { PauseForm } from "./pause-form";

export default async function PausePage() {
  await connection();
  const now = clock();
  const pause = await loadPause(getDb(), now);
  const today = dayOf(now);

  return (
    <main>
      <BackLink href="/chores" />
      <header className="room-header" data-paint="rose">
        <h1>הפסקה במטלות</h1>
      </header>
      <p className="chore-sub">בזמן ההפסקה לא מציעים מטלות, והשעון של כל מטלה עומד. כשחוזרים לא הכול מאחר.</p>
      <PauseForm
        initial={{ from: formatDate(pause && pause.from > today ? pause.from : today), to: pause ? formatDate(pause.to) : "" }}
        editing={!!pause}
      />
      {pause && (
        <form action={endPauseAction} className="pause-end">
          <button type="submit" className="button button-quiet" data-testid="pause-end">
            {pauseEndLabel(pause, today)}
          </button>
        </form>
      )}
    </main>
  );
}
