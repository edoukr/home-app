"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import type { ChoreRow, Dot } from "@/lib/chores";
import { ChoreBar } from "./chore-bar";
import { useDone } from "./use-done";

export type TodayCard = ChoreRow & { done: boolean };

const CONFETTI = [0, 1, 2, 3, 4, 5, 6, 7];

function Card({
  card,
  done,
  onDone,
  burst,
  testId = "chore-card",
}: {
  card: ChoreRow;
  done: boolean;
  onDone: () => void;
  burst: boolean;
  testId?: string;
}) {
  return (
    <li className="chore-card" data-done={done} data-testid={testId}>
      <span className="chore-info">
        <span className="chore-name">{card.name}</span>
        {card.sub && <small className="chore-sub">{card.sub}</small>}
        <ChoreBar tone={card.tone} fill={card.fill} />
      </span>
      <button
        type="button"
        className="chore-done"
        aria-label={`סימון כבוצע: ${card.name}`}
        aria-pressed={done}
        disabled={done}
        onClick={onDone}
      >
        {done ? "✓" : ""}
      </button>
      {burst && (
        <span className="confetti" aria-hidden="true">
          {CONFETTI.map((i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}
        </span>
      )}
    </li>
  );
}

/** The "היום" screen: up to 3 cards, the week row and one quiet link. */
export function TodayView({
  cards,
  dots,
  weekLine,
  more,
  allClear,
  bonus,
}: {
  cards: TodayCard[];
  dots: Dot[];
  weekLine: string;
  more: number;
  allClear: boolean;
  bonus?: ChoreRow;
}) {
  const { overrides, done, toastView } = useDone();
  const [burst, setBurst] = useState<string | null>(null);
  const isDone = (c: TodayCard) => overrides[c.id] ?? c.done;
  const clear = allClear || cards.every(isDone);

  function tap(id: string, name: string) {
    done(id, name);
    setBurst(id);
    setTimeout(() => setBurst((b) => (b === id ? null : b)), 800);
  }

  return (
    <>
      {cards.length > 0 && (
        <ul className="chore-cards" data-testid="chore-cards">
          {cards.map((c) => (
            <Card key={c.id} card={c} done={isDone(c)} burst={burst === c.id} onDone={() => tap(c.id, c.name)} />
          ))}
        </ul>
      )}

      {clear && <p className="chore-clear" data-testid="chore-clear">הכול נקי להיום</p>}

      {clear && cards.length > 0 && bonus && !overrides[bonus.id] && (
        <section aria-label="עוד אחת">
          <h2 className="section-title">עוד אחת (לא חובה)</h2>
          <ul className="chore-cards">
            <Card testId="chore-bonus" card={bonus} done={false} burst={burst === bonus.id} onDone={() => tap(bonus.id, bonus.name)} />
          </ul>
        </section>
      )}

      <div className="chore-week" role="img" aria-label="השבוע">
        {dots.map((d) => (
          <span key={d.date} className="chore-dot-col">
            <span className="chore-dot" data-filled={d.filled} data-today={d.today} />
            <small>{d.label}</small>
          </span>
        ))}
      </div>
      {weekLine && <p className="chore-week-line" data-testid="week-line">{weekLine}</p>}

      <div className="chore-more">
        <Link href="/chores/all" className="text-button">
          {more > 0 ? `עוד ${more} ←` : "כל המטלות ←"}
        </Link>
      </div>
      {toastView}
    </>
  );
}
