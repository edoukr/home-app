"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { MAX_ITEM_LENGTH, sortItemsStable, typedItemLine, typedPriceLabel, type ItemField } from "@/lib/projects";
import { NameAndPrice } from "./name-and-price";
import { DeleteWithUndo } from "./undo-host";
import { StoreSelect, type StoreOption } from "./store-select";
import { ItemAdd } from "./item-add";
import { buyItemAction, deleteItemAction, editItemAction, toggleItemAction } from "./actions";

export type ItemRowData = {
  id: string;
  projectId: string;
  kind: "task" | "buy";
  done: boolean;
  createdAt: string;
  /** Text and price, ready to show. */
  line: string;
  /** The price part of the line ("₪30"), "" for none. Shown apart from the text so mixed-direction names stay whole. */
  priceLabel: string;
  /** Store name, "" for none. */
  store: string;
  /** For the edit fields: text, price in shekels as typed, store id. */
  text: string;
  price: string;
  storeId: string;
  /** Added on this screen, not saved yet: no tick, edit or delete until it is. */
  pending?: boolean;
};

export type Stores ={ stores: readonly StoreOption[]; defaultStore?: string };

/** A short error at the bottom of the screen that goes away by itself. */
function ErrorToast({ message, onDone }: { message: string; onDone: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDone, 6000);
    return () => clearTimeout(timer);
  }, [onDone]);
  return (
    <div className="toast" role="alert" data-testid="error-toast">
      <span>{message}</span>
    </div>
  );
}

/** Tap a line to change it: the same fields as the add row, with שמירה / ביטול. */
export function EditForm({ item, stores, defaultStore, onClose }: { item: ItemRowData; onClose: () => void } & Stores) {
  const [errors, setErrors] = useState<Partial<Record<ItemField, string>>>({});
  const [pending, start] = useTransition();
  const buy = item.kind === "buy";
  const message = errors.text ?? errors.price;
  return (
    <form
      className="proj-add proj-edit-item"
      onKeyDown={(ev) => { if (ev.key === "Escape") onClose(); }}
      onSubmit={(ev) => {
        ev.preventDefault();
        const data = new FormData(ev.currentTarget);
        start(async () => {
          const result = await editItemAction(data);
          if (result.errors) setErrors(result.errors);
          else onClose();
        });
      }}
    >
      <input type="hidden" name="projectId" value={item.projectId} />
      <input type="hidden" name="id" value={item.id} />
      <input
        name="text"
        defaultValue={item.text}
        autoFocus
        required
        maxLength={MAX_ITEM_LENGTH}
        aria-label={buy ? "פריט לקנייה" : "המשימה"}
        aria-invalid={!!errors.text}
        autoComplete="off"
        className="proj-text"
      />
      {buy && (
        <>
          <input
            name="price"
            defaultValue={item.price}
            inputMode="decimal"
            placeholder="₪"
            aria-label="מחיר (₪, לא חובה)"
            aria-invalid={!!errors.price}
            autoComplete="off"
            className="proj-price"
          />
          {stores.length > 0 && <StoreSelect stores={stores} defaultStore={defaultStore} defaultValue={item.storeId} />}
        </>
      )}
      <button type="submit" disabled={pending}>שמירה</button>
      <button type="button" className="text-button" onClick={onClose}>ביטול</button>
      {message && <small className="field-error" role="alert">{message}</small>}
    </form>
  );
}

/** A priced to-buy item being ticked: "כמה שילמנו?" with the price filled in (#912). Saving logs the expense. */
function PaidForm({ item, onDone, onJustMark }: { item: ItemRowData; onDone: () => void; onJustMark: () => void }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="proj-add proj-add-cost"
      data-testid="paid-form"
      onKeyDown={(ev) => { if (ev.key === "Escape") onDone(); }}
      onSubmit={(ev) => {
        ev.preventDefault();
        const data = new FormData(ev.currentTarget);
        start(async () => {
          const message = await buyItemAction(data);
          if (message) setError(message);
          else onDone();
        });
      }}
    >
      <input type="hidden" name="projectId" value={item.projectId} />
      <input type="hidden" name="id" value={item.id} />
      <label className="field">
        <span>כמה שילמנו?</span>
        <input name="amount" defaultValue={item.price} autoFocus inputMode="decimal" autoComplete="off" aria-invalid={!!error} className="proj-price" />
      </label>
      <button type="submit" disabled={pending}>שמירה</button>
      <button type="button" className="text-button" disabled={pending} onClick={onJustMark}>רק לסמן</button>
      {error && <small className="field-error" role="alert">{error}</small>}
    </form>
  );
}

function Row({ item, stores, defaultStore, onDelete, onDeleteError }: { item: ItemRowData; onDelete: (id: string) => void; onDeleteError: () => void } & Stores) {
  // The tick shows at once; the server catches up a moment later.
  const [done, setDone] = useOptimistic(item.done);
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [gone, setGone] = useState(false);
  const router = useRouter();
  const tickForm = useRef<HTMLFormElement>(null);
  // Ticking a priced to-buy item asks what was paid first; unticking and tasks go straight through.
  const asksPrice = item.kind === "buy" && !done && item.price !== "";
  const justMark = async (formData: FormData) => {
    setAsking(false);
    setDone(!done);
    setFailed(false);
    try {
      const result = await toggleItemAction(formData);
      // The row stays until the toast closes, then the list loads fresh and it is gone.
      if (result.gone) setGone(true);
    } catch {
      // The tick goes back on its own; say why.
      setFailed(true);
    }
  };
  if (editing) {
    return (
      <li data-done={done} data-editing="true">
        <EditForm item={item} stores={stores} defaultStore={defaultStore} onClose={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li data-done={done}>
      <form ref={tickForm} action={justMark}>
        <input type="hidden" name="projectId" value={item.projectId} />
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="done" value={String(!done)} />
        <button
          type="submit"
          className="todo-check"
          role="checkbox"
          disabled={item.pending}
          aria-checked={done}
          aria-label={item.line}
          onClick={(ev) => {
            if (!asksPrice) return;
            ev.preventDefault();
            setAsking(!asking);
          }}
        >
          {done ? "✓" : ""}
        </button>
      </form>
      <button type="button" className="todo-text todo-edit" disabled={item.pending} onClick={() => setEditing(true)} aria-label={`עריכה: ${item.line}`}>
        <NameAndPrice name={item.text} price={item.priceLabel} />
      </button>
      {item.store && <small className="todo-store">{item.store}</small>}
      {!item.pending && (
        <DeleteWithUndo
          action={deleteItemAction}
          kind="item"
          fields={{ projectId: item.projectId, id: item.id }}
          label={`מחיקה: ${item.line}`}
          name={item.text}
          onOptimisticDelete={() => onDelete(item.id)}
          onError={onDeleteError}
        />
      )}
      {asking && <PaidForm item={item} onDone={() => setAsking(false)} onJustMark={() => tickForm.current?.requestSubmit()} />}
      {gone && <ErrorToast message={`${item.text} נמחק בינתיים`} onDone={() => { setGone(false); router.refresh(); }} />}
      {failed && <ErrorToast message="לא הצלחנו לשמור את הסימון. נסו שוב" onDone={() => setFailed(false)} />}
    </li>
  );
}

/**
 * Open items first, ticked ones at the bottom, but only as of the page load: ticking a row never
 * moves the rows around it, so the next tap lands on the row you meant.
 */
function ItemList({ items, stores = [], defaultStore, foldDone = false, onDelete, onDeleteError }: { items: ItemRowData[]; foldDone?: boolean; onDelete: (id: string) => void; onDeleteError: () => void } & Partial<Stores>) {
  const [seen, setSeen] = useState<ReadonlyMap<string, boolean>>(() => new Map(items.map((i) => [i.id, i.done])));
  if (items.some((i) => !seen.has(i.id))) {
    setSeen(new Map([...seen, ...items.filter((i) => !seen.has(i.id)).map((i): [string, boolean] => [i.id, i.done])]));
  }
  const sorted = sortItemsStable(items, seen);
  // Tasks that were already done when the page loaded fold away; a task ticked just now stays where it is.
  // A folded task that is open again (unticked, saved) leaves the fold on the next render.
  const isFolded = (i: ItemRowData) => foldDone && !!seen.get(i.id) && i.done;
  const folded = sorted.filter(isFolded);
  const open = sorted.filter((i) => !isFolded(i));
  const rows = (list: ItemRowData[]) => list.map((i) => <Row key={i.id} item={i} stores={stores} defaultStore={defaultStore} onDelete={onDelete} onDeleteError={onDeleteError} />);
  return (
    <>
      <ul className="todo-items">{rows(open)}</ul>
      {folded.length > 0 && (
        <details className="proj-done" data-testid="folded-tasks">
          <summary>בוצעו</summary>
          <ul className="todo-items">{rows(folded)}</ul>
        </details>
      )}
    </>
  );
}

type Op = { type: "add"; row: ItemRowData } | { type: "delete"; id: string };

/**
 * One list with its add row. A new item shows at once (until the server has it) and a deleted one
 * disappears at once; if the save fails the list goes back and a short message says so.
 */
export function ItemSection({
  projectId,
  kind,
  items,
  stores,
  defaultStore,
  resetKey,
  foldDone = false,
}: { projectId: string; kind: "task" | "buy"; items: ItemRowData[]; stores: readonly StoreOption[]; defaultStore?: string; resetKey: string; foldDone?: boolean }) {
  const [shown, change] = useOptimistic(items, (list: ItemRowData[], op: Op) => (op.type === "add" ? [...list, op.row] : list.filter((i) => i.id !== op.id)));
  const [failed, setFailed] = useState(false);
  const counter = useRef(0);
  const add = (text: string, price: string) => {
    const t = text.trim();
    if (!t) return;
    const p = price.trim();
    change({
      type: "add",
      row: { id: `pending-${counter.current++}`, projectId, kind, done: false, createdAt: "", line: typedItemLine(t, p), priceLabel: typedPriceLabel(p), store: "", text: t, price: p, storeId: "", pending: true },
    });
  };
  return (
    <>
      <ItemAdd projectId={projectId} kind={kind} stores={stores} defaultStore={defaultStore} resetKey={resetKey} onOptimisticAdd={add} />
      {shown.length === 0 ? (
        <p className="todo-empty">{kind === "buy" ? "אין מה לקנות." : "אין משימות."}</p>
      ) : (
        <ItemList
          items={shown}
          stores={stores}
          defaultStore={defaultStore}
          foldDone={foldDone}
          onDelete={(id) => change({ type: "delete", id })}
          onDeleteError={() => setFailed(true)}
        />
      )}
      {failed && <ErrorToast message="לא נשמר, נסו שוב" onDone={() => setFailed(false)} />}
    </>
  );
}
