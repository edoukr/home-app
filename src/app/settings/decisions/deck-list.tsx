"use client";

import { useState } from "react";
import {
  filterChoices,
  filterQuery,
  KIND_TEXT,
  matches,
  PLACE_TEXT,
  STATUS_TEXT,
  STATUSES,
  type Deck,
  type DeckFilter,
  type Pick,
} from "@/lib/deck";
import { DeckCard } from "./deck-card";

/**
 * The deck's proposals, filtered by status, type and page. A card picked here stays in
 * view (with what was picked) until the filter changes, so a tap never makes it vanish.
 */
export function DeckList({ deck, picks, initial }: { deck: Deck; picks: Record<number, Pick>; initial: DeckFilter }) {
  const [filter, setFilter] = useState<DeckFilter>(initial);
  const [kept, setKept] = useState<ReadonlySet<number>>(new Set());
  const choose = (next: DeckFilter) => {
    setFilter(next);
    setKept(new Set());
    window.history.replaceState(window.history.state, "", window.location.pathname + filterQuery(next));
  };
  const { kinds, places } = filterChoices(deck, picks, filter);
  const shown = deck.sections.filter((s) => kept.has(s.issue) || matches(s, picks[s.issue], filter));
  const narrowed = filter.kind || filter.place;

  return (
    <>
      <nav className="seg deck-statuses" aria-label="סטטוס">
        {STATUSES.map((st) => (
          <button key={st} type="button" aria-pressed={filter.status === st} onClick={() => choose({ ...filter, status: st })}>
            {STATUS_TEXT[st]}
          </button>
        ))}
      </nav>
      {kinds.length > 0 && (
        <div className="deck-filter" role="group" aria-label="סוג">
          <span className="deck-filter-label">סוג</span>
          <button type="button" className="chip-btn" aria-pressed={!filter.kind} onClick={() => choose({ ...filter, kind: undefined })}>
            הכול
          </button>
          {kinds.map((k) => (
            <button key={k} type="button" className="chip-btn" aria-pressed={filter.kind === k} onClick={() => choose({ ...filter, kind: k })}>
              {KIND_TEXT[k]}
            </button>
          ))}
        </div>
      )}
      {places.length > 0 && (
        <div className="deck-filter" role="group" aria-label="דף">
          <span className="deck-filter-label">דף</span>
          <button type="button" className="chip-btn" aria-pressed={!filter.place} onClick={() => choose({ ...filter, place: undefined })}>
            הכול
          </button>
          {places.map((p) => (
            <button key={p} type="button" className="chip-btn" aria-pressed={filter.place === p} onClick={() => choose({ ...filter, place: p })}>
              {PLACE_TEXT[p]}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 && (
        <p className="manage-hint" data-testid="deck-empty">
          {filter.status === "open" && !narrowed ? "אין הצעות שמחכות להחלטה." : "אין כאן הצעות."}
        </p>
      )}
      {shown.map((s) => (
        <DeckCard
          key={s.issue}
          deck={deck.id}
          section={s}
          pick={picks[s.issue]}
          onPick={() => setKept((k) => (k.has(s.issue) ? k : new Set(k).add(s.issue)))}
        />
      ))}
    </>
  );
}
