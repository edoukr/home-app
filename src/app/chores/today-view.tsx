"use client";

import Link from "next/link";
import { useState, useTransition, type CSSProperties } from "react";
import { orderAction } from "./actions";
import type { ChoreRow, DayLogRow } from "@/lib/chores";
import { withFrom } from "@/lib/nav";
import type { OrderInfo } from "@/lib/order-day";
import { ChoreBar } from "./chore-bar";
import { DayLogList } from "./day-parts";
import { OrderSheet } from "./order-sheet";
import { useDone } from "./use-done";

export type TodayCard = ChoreRow & { done: boolean; order?: OrderInfo };

const CONFETTI = [0, 1, 2, 3, 4, 5, 6, 7];

function Card({
  card,
  done,
  onDone,
  onUndo,
  burst,
  testId = "chore-card",
}: {
  card: ChoreRow;
  done: boolean;
  onDone: () => void;
  onUndo?: () => void;
  burst: boolean;
  testId?: string;
}) {
  return (
    <li className="chore-card" data-done={done} data-testid={testId}>
      <span className="chore-info">
        <span className="chore-name">{card.name}</span>
        {card.sub && <small className="chore-sub">{card.sub}</small>}
        <ChoreBar tone={card.tone} fill={card.fill} fixed={card.fixed} />
      </span>
      <button
        type="button"
        className="chore-done"
        aria-label={`סימון כבוצע: ${card.name}`}
        aria-pressed={done}
        disabled={done && !onUndo}
        onClick={done ? onUndo : onDone}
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

/** The order day card: flat ochre, the list one tap away, and the sheet after ordering. */
function OrderCard({ card, done, onOrdered }: { card: TodayCard; done: boolean; onOrdered: () => void }) {
  const [open, setOpen] = useState(false);
  const order = card.order!;
  const [pending, startTransition] = useTransition();
  // An empty list has nothing to record: one tap marks the order day done.
  function tap() {
    if (order.count > 0) return setOpen(true);
    startTransition(async () => {
      const result = await orderAction(card.id, {});
      if (result.ok) onOrdered();
    });
  }
  return (
    <li className="chore-card chore-order" data-done={done} data-testid="order-card">
      <span className="chore-info">
        <span className="chore-name">{card.name}</span>
        <small className="chore-sub chore-order-sub">
          <span>{done ? card.sub : order.text}</span>
          {!done && (
            <Link href={withFrom("/inventory/shopping", "/chores")} className="chore-order-link">
              לרשימה ←
            </Link>
          )}
        </small>
      </span>
      <button
        type="button"
        className="chore-done"
        aria-label={`סימון כבוצע: ${card.name}`}
        aria-pressed={done}
        disabled={done || pending}
        onClick={tap}
      >
        {done ? "✓" : ""}
      </button>
      {open && !done && (
        <div className="chore-order-sheet">
          <OrderSheet
            choreId={card.id}
            stores={order.stores}
            onCancel={() => setOpen(false)}
            onDone={() => {
              setOpen(false);
              onOrdered();
            }}
          />
        </div>
      )}
    </li>
  );
}

/** The "היום" screen: up to 3 cards, the week row and one quiet link. */
export function TodayView({
  cards,
  doneToday,
  weekLine,
  more,
  allClear,
  idleText,
  empty,
  bonus,
}: {
  cards: TodayCard[];
  doneToday: DayLogRow[];
  weekLine: string;
  more: number;
  allClear: boolean;
  /** The line when there are no cards (Shabbat, no chores, or clean). */
  idleText: string;
  /** There are no chores at all. */
  empty: boolean;
  bonus?: ChoreRow;
}) {
  const { overrides, done, undone, reset, toastView } = useDone();
  const [burst, setBurst] = useState<string | null>(null);
  const [ordered, setOrdered] = useState<string | null>(null);
  const isDone = (c: TodayCard) => c.id === ordered || (overrides[c.id] ?? c.done);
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
          {cards.map((c) =>
            c.order ? (
              <OrderCard key={c.id} card={c} done={isDone(c)} onOrdered={() => setOrdered(c.id)} />
            ) : (
            <Card key={c.id} card={c} done={isDone(c)} burst={burst === c.id} onDone={() => tap(c.id, c.name)} onUndo={() => undone(c.id)} />
            ),
          )}
        </ul>
      )}

      {clear && (
        <p className="chore-clear" data-testid="chore-clear">
          {cards.length === 0 ? idleText : more > 0 ? "סיימתם את של היום" : "הכול נקי להיום"}
        </p>
      )}
      {cards.length === 0 && empty && (
        <Link href="/chores/new" className="button" data-testid="chore-new">
          + מטלה חדשה
        </Link>
      )}

      {clear && cards.length > 0 && bonus && !overrides[bonus.id] && (
        <section aria-label="עוד אחת">
          <h2 className="section-title">עוד אחת (לא חובה)</h2>
          <ul className="chore-cards">
            <Card testId="chore-bonus" card={bonus} done={false} burst={burst === bonus.id} onDone={() => tap(bonus.id, bonus.name)} />
          </ul>
        </section>
      )}

      <DayLogList logs={doneToday} title="נעשה היום" onUndo={(l) => reset(l.choreId)} />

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
