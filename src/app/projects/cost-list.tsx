"use client";

import { useState, useTransition } from "react";
import { MAX_ITEM_LENGTH } from "@/lib/projects";
import { NameAndPrice } from "./name-and-price";
import { DeleteWithUndo } from "./undo-host";
import { EditForm, type ItemRowData, type Stores } from "./item-list";
import { deleteCostAction, editCostAction, type CostFormState } from "./actions";

export type CostRowData = {
  id: string;
  projectId: string;
  text: string;
  /** Amount in shekels as typed, for the edit field. */
  amount: string;
  /** Amount ready to show ("₪120"). */
  amountLabel: string;
  /** "text · ₪120", for labels. */
  line: string;
};

/** Tap a cost to change it: the same fields as the add row, with שמירה / ביטול. */
function CostEditForm({ cost, onClose }: { cost: CostRowData; onClose: () => void }) {
  const [errors, setErrors] = useState<NonNullable<CostFormState["errors"]>>({});
  const [pending, start] = useTransition();
  const [full, setFull] = useState(cost.text.length >= MAX_ITEM_LENGTH);
  const message = errors.text ?? errors.amount;
  return (
    <form
      className="proj-add proj-add-cost proj-edit-item"
      data-testid="cost-edit"
      onKeyDown={(ev) => { if (ev.key === "Escape") onClose(); }}
      onSubmit={(ev) => {
        ev.preventDefault();
        const data = new FormData(ev.currentTarget);
        start(async () => {
          const result = await editCostAction(data);
          if (result.errors) setErrors(result.errors);
          else onClose();
        });
      }}
    >
      <input type="hidden" name="projectId" value={cost.projectId} />
      <input type="hidden" name="id" value={cost.id} />
      <input
        name="text"
        defaultValue={cost.text}
        autoFocus
        required
        maxLength={MAX_ITEM_LENGTH}
        onInput={(ev) => setFull(ev.currentTarget.value.length >= MAX_ITEM_LENGTH)}
        aria-label="תיאור העלות"
        aria-invalid={!!errors.text}
        autoComplete="off"
        className="proj-text"
      />
      <input
        name="amount"
        defaultValue={cost.amount}
        required
        inputMode="decimal"
        placeholder="₪"
        aria-label="סכום (₪)"
        aria-invalid={!!errors.amount}
        autoComplete="off"
        className="proj-price"
      />
      <button type="submit" disabled={pending}>שמירה</button>
      <button type="button" className="text-button" onClick={onClose}>ביטול</button>
      {full && !errors.text && <small className="field-hint" role="status">הגעתם למקסימום: {MAX_ITEM_LENGTH} תווים</small>}
      {message && <small className="field-error" role="alert">{message}</small>}
    </form>
  );
}

function CostRow({ cost }: { cost: CostRowData }) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li data-editing="true">
        <CostEditForm cost={cost} onClose={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li>
      <button type="button" className="todo-text todo-edit" onClick={() => setEditing(true)} aria-label={`עריכה: ${cost.line}`}>
        <NameAndPrice name={cost.text} price={cost.amountLabel} />
      </button>
      <DeleteWithUndo action={deleteCostAction} kind="cost" fields={{ projectId: cost.projectId, id: cost.id }} label={`מחיקה: ${cost.line}`} name={cost.text} />
    </li>
  );
}

/** A bought to-buy item counted as a cost: tapping it edits the item itself. */
function BoughtRow({ item, stores, defaultStore }: { item: ItemRowData } & Stores) {
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <li data-testid="bought-cost" data-editing="true">
        <EditForm item={item} stores={stores} defaultStore={defaultStore} onClose={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li data-testid="bought-cost">
      <button type="button" className="todo-text todo-edit" onClick={() => setEditing(true)} aria-label={`עריכה: ${item.line}`}>
        <NameAndPrice name={item.text} price={item.priceLabel} />
      </button>
      <small className="todo-store">מהרשימה</small>
    </li>
  );
}

export function CostList({ costs, bought, stores, defaultStore }: { costs: CostRowData[]; bought: ItemRowData[] } & Stores) {
  return (
    <ul className="todo-items">
      {costs.map((c) => <CostRow key={c.id} cost={c} />)}
      {bought.map((b) => <BoughtRow key={b.id} item={b} stores={stores} defaultStore={defaultStore} />)}
    </ul>
  );
}
