"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { orderAction } from "./actions";
import { stableOrder, type ChoreRow, type DayLogRow } from "@/lib/chores";
import { withFrom } from "@/lib/nav";
import type { OrderInfo } from "@/lib/order-day";
import { ChoreBar } from "./chore-bar";
import { DayLogList } from "./day-parts";
import { OrderSheet } from "./order-sheet";
import { useDone } from "./use-done";

export type TodayCard = ChoreRow & { done: boolean; order?: OrderInfo; skippable?: boolean };

function Card({
  card,
  done,
  onDone,
  onUndo,
  onSkip,
  testId = "chore-card",
}: {
  card: ChoreRow;
  done: boolean;
  onDone: () => void;
  onUndo?: () => void;
  /** "לא היום": only for a card that is not done yet. */
  onSkip?: () => void;
  testId?: string;
}) {
  return (
    <li className="chore-card" data-done={done} data-testid={testId}>
      <span className="chore-info">
        <span className="chore-name">{card.name}</span>
        {card.sub && <small className="chore-sub">{card.sub}</small>}
        <ChoreBar tone={card.tone} fill={card.fill} fixed={card.fixed} />
        {onSkip && !done && (
          <button type="button" className="text-button chore-skip" aria-label={`לא היום: ${card.name}`} onClick={onSkip}>
            לא היום
          </button>
        )}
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
    </li>
  );
}

/** The order day card: flat ochre, the list one tap away, and the sheet after ordering. */
function OrderCard({ card, done, onOrdered }: { card: TodayCard; done: boolean; onOrdered: (logId: string | null, total: number) => void }) {
  const [open, setOpen] = useState(false);
  const order = card.order!;
  const [pending, startTransition] = useTransition();
  // An empty list has nothing to record: one tap marks the order day done.
  function tap() {
    if (order.count > 0) return setOpen(true);
    startTransition(async () => {
      const result = await orderAction(card.id, {});
      if (result.ok) onOrdered(result.logId, result.total);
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
            onDone={(result) => {
              setOpen(false);
              onOrdered(result.logId, result.total);
            }}
          />
        </div>
      )}
    </li>
  );
}

/** The "היום" screen: up to 3 cards, the week row and one quiet link. */
export function TodayView({
  cards: allCards,
  doneToday,
  more,
  allClear,
  idleText,
  bonus,
}: {
  cards: TodayCard[];
  doneToday: DayLogRow[];
  more: number;
  allClear: boolean;
  /** The line when there are no cards (Shabbat, no chores, or clean). */
  idleText: string;
  bonus?: ChoreRow;
}) {
  const [ordered, setOrdered] = useState<string | null>(null);
  const { overrides, hidden, done, ordered: showOrdered, skip, undone, reset, toastView } = useDone(
    allCards.map((c) => c.id).join(","),
    () => setOrdered(null),
  );
  const isDone = (c: TodayCard) => c.id === ordered || (overrides[c.id] ?? c.done);
  // A tap changes the card, never where it sits, until you leave: the server's new order is ignored.
  const [order, setOrder] = useState(() => allCards.map((c) => c.id));
  const nextOrder = stableOrder(order, allCards.map((c) => c.id));
  if (nextOrder.join(",") !== order.join(",")) setOrder(nextOrder);
  const byId = new Map(allCards.map((c) => [c.id, c] as const));
  const cards = nextOrder.map((id) => byId.get(id)!).filter((c) => !hidden[c.id]);
  const clear = allClear || cards.every(isDone);

  const statusLine = cards.length === 0 ? idleText : more === 0 ? "הכול נקי להיום" : "";
  // A chore ticked on a card shows once, on the card. The list is only for ticks from elsewhere.
  // The order card's toast has its own "בטל" (it removes the log and expenses); its log also keeps the list's "ביטול".
  const onCard = new Set(allCards.filter((c) => !c.order).map((c) => c.id));
  const offCard = doneToday.filter((l) => !onCard.has(l.choreId));

  function tap(id: string, name: string) {
    done(id, name);
  }

  return (
    <>
      {cards.length > 0 && (
        <ul className="chore-cards" data-testid="chore-cards">
          {cards.map((c) =>
            c.order ? (
              <OrderCard key={c.id} card={c} done={isDone(c)} onOrdered={(logId, total) => {
                  setOrdered(c.id);
                  showOrdered(c.id, c.name, logId, total);
                }} />
            ) : (
            <Card
              key={c.id}
              card={c}
              done={isDone(c)}
              onDone={() => tap(c.id, c.name)}
              onUndo={() => undone(c.id)}
              onSkip={c.skippable ? () => skip(c.id, c.name) : undefined}
            />
            ),
          )}
        </ul>
      )}

      {/* One status line. With more due under "עוד N", the ticked cards speak for themselves. */}
      {clear && statusLine && (
        <p className="chore-clear" data-testid="chore-clear">
          {statusLine}
        </p>
      )}

      {clear && cards.length > 0 && bonus && !overrides[bonus.id] && (
        <section aria-label="עוד אחת">
          <h2 className="section-title">עוד אחת (לא חובה)</h2>
          <ul className="chore-cards">
            <Card testId="chore-bonus" card={bonus} done={false} onDone={() => tap(bonus.id, bonus.name)} />
          </ul>
        </section>
      )}

      <DayLogList logs={offCard} title="נעשה היום" onUndo={(l) => reset(l.choreId)} />

      {more > 0 && (
        <div className="chore-more">
          <Link href="/chores/all" className="text-button" data-testid="chores-more">
            {`עוד ${more} ←`}
          </Link>
        </div>
      )}
      {toastView}
    </>
  );
}
