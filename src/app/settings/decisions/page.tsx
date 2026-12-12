import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { requireAdmin } from "@/app/settings/require-admin";
import { getDb } from "@/lib/db";
import { loadDeck, loadPicks, openText } from "@/lib/deck";
import { todayIso } from "@/lib/expenses";
import { dayHeading } from "@/lib/sync-history";
import { DeckCard } from "./deck-card";

export default async function DecisionsPage() {
  await connection();
  await requireAdmin();
  const loaded = await loadDeck();
  const deck = loaded.status === "ok" ? loaded.deck : null;
  const picks = deck ? await loadPicks(getDb(), deck.id) : {};
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>החלטות</h1>
      </header>

      {loaded.status === "error" && <p className="manage-hint" role="alert">לא הצלחנו לטעון את ההחלטות. נסו שוב בעוד כמה דקות.</p>}
      {(loaded.status === "none" || deck?.sections.length === 0) && <p className="manage-hint">אין כרגע הצעות שמחכות להחלטה.</p>}

      {deck && deck.sections.length > 0 && (
        <>
          <p className="manage-hint" data-testid="deck-summary">
            הצעות מ{dayHeading(deck.id, todayIso(new Date()))}. {openText(deck, picks)}.
          </p>
          <p className="manage-hint">כל הצעה: למה, למי זה טוב, איך זה ייראה, ואפשרויות. בחירה באפשרות שולחת אותה לבנייה.</p>
          {deck.sections.map((s) => (
            <DeckCard key={s.issue} deck={deck.id} section={s} pick={picks[s.issue]} />
          ))}
        </>
      )}
      {deck && deck.waiting > 0 && (
        <p className="manage-hint" data-testid="deck-waiting">
          {deck.waiting === 1 ? "עוד הצעה אחת בהכנה" : `עוד ${deck.waiting} הצעות בהכנה`}: יגיעו בחבילה הבאה.
        </p>
      )}
    </main>
  );
}
