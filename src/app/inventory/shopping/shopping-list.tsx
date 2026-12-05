"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import {
  backToStockText,
  checkedCount,
  lineLabel,
  lineSub,
  toggleLine,
  UNDO_SECONDS,
  type Line,
  type Section,
  type Undo,
} from "@/lib/shopping";
import { addLineAction, checkLineAction, finishAction, undoAction } from "./actions";

function Row({ line, onTick }: { line: Line; onTick: (line: Line) => void }) {
  const sub = lineSub(line);
  return (
    <li className="shop-item" data-checked={line.checked}>
      <button type="button" className="shop-line" role="checkbox" aria-checked={line.checked} aria-label={lineLabel(line)} onClick={() => onTick(line)}>
        <span className="shop-box" aria-hidden="true">{line.checked ? "✓" : ""}</span>
        <span className="shop-info">
          <span className="shop-name">{lineLabel(line)}</span>
          {sub && <span className="inv-sub">{sub}</span>}
        </span>
      </button>
      {line.key.startsWith("o:") && (
        <Link className="shop-save" href={`/inventory/new?name=${encodeURIComponent(line.name)}&oneOff=${encodeURIComponent(line.key.slice(2))}&from=${encodeURIComponent("/inventory/shopping")}`}>
          שמירה במלאי
        </Link>
      )}
    </li>
  );
}

/** The sheet of one store: how many go back to stock, what we paid. */
function FinishSheet({ section, onDone, onCancel }: { section: Section; onDone: (undo: Undo) => void; onCancel: () => void }) {
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const count = checkedCount(section);
  function submit(form: FormData) {
    startTransition(async () => {
      const result = await finishAction(section.storeId, String(form.get("amount") ?? ""));
      if (result.ok) onDone(result.undo);
      else setError(result.error);
    });
  }
  return (
    <form action={submit} className="shop-sheet" role="group" aria-label={`סיום קניות: ${section.title}`}>
      <strong>{backToStockText(count)}</strong>
      <label className="field">
        <span>כמה שילמנו? (₪, לא חובה)</span>
        <input name="amount" inputMode="decimal" autoComplete="off" aria-invalid={!!error} autoFocus />
        {error && <small className="field-error" role="alert">{error}</small>}
      </label>
      <div className="sug-actions">
        <button type="submit" className="button" disabled={pending}>{pending ? "שומר…" : "שמירה"}</button>
        <button type="button" className="button button-quiet" onClick={onCancel}>ביטול</button>
      </div>
    </form>
  );
}

/** One text field: type a name, Enter. No other setup. */
function AddBox() {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const text = name;
    startTransition(async () => {
      const result = await addLineAction(text);
      if (result.ok) {
        setName("");
        setError("");
      } else setError(result.error);
    });
  }
  return (
    <form onSubmit={submit} className="field" role="search" aria-label="הוספה לרשימה">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="מה להוסיף לרשימה?"
        aria-label="הוספה לרשימה"
        aria-invalid={!!error}
        autoComplete="off"
        enterKeyHint="done"
        disabled={pending}
      />
      {error && <small className="field-error" role="alert">{error}</small>}
    </form>
  );
}

/** The shopping list: tick in the store, finish per store, undo for a few seconds. */
export function ShoppingList({ sections }: { sections: Section[] }) {
  const router = useRouter();
  const [shown, tickNow] = useOptimistic(sections, (current, key: string) => toggleLine(current, key));
  const [, startTransition] = useTransition();
  const [openStore, setOpenStore] = useState<string | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);

  // Both phones see the same ticks: look again when the app comes back to the front.
  useEffect(() => {
    const refresh = () => document.visibilityState === "visible" && router.refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), UNDO_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [undo]);

  const tick = (line: Line) =>
    startTransition(async () => {
      tickNow(line.key);
      await checkLineAction(line.key, !line.checked);
    });

  return (
    <>
      <AddBox />
      {shown.length === 0 && (
        <div className="empty">
          <strong>אין מה לקנות</strong>
          הכול במלאי.
        </div>
      )}
      <div data-testid="shopping-list">
        {shown.map((s) => {
          const ticked = checkedCount(s);
          return (
            <section key={s.storeId} aria-labelledby={`store-${s.storeId}`} className="shop-store" data-testid={`store-${s.title}`}>
              <h2 id={`store-${s.storeId}`} className="shop-store-title">
                <span>{s.title}</span>
                <span className="shop-store-count">{s.groups.reduce((n, g) => n + g.lines.length, 0)}</span>
              </h2>
              {s.groups.map((g) => (
                <div key={g.title} className="shop-group">
                  <h3 className="section-title">{g.title}</h3>
                  <ul className="inv-list">
                    {g.lines.map((l) => <Row key={l.key} line={l} onTick={tick} />)}
                  </ul>
                </div>
              ))}
              {openStore === s.storeId && ticked > 0 ? (
                <FinishSheet
                  section={s}
                  onCancel={() => setOpenStore(null)}
                  onDone={(u) => {
                    setOpenStore(null);
                    setUndo(u);
                  }}
                />
              ) : (
                ticked > 0 && (
                  <div className="shop-finish">
                    <button type="button" className="button" onClick={() => setOpenStore(s.storeId)}>
                      סיימנו קניות · {s.title} ({ticked})
                    </button>
                  </div>
                )
              )}
            </section>
          );
        })}
      </div>
      {undo && (
        <div className="toast" role="status">
          <span>הקנייה נשמרה</span>
          <button
            type="button"
            className="toast-btn"
            onClick={() => {
              const u = undo;
              setUndo(null);
              startTransition(async () => {
                await undoAction(u);
              });
            }}
          >
            ביטול
          </button>
        </div>
      )}
    </>
  );
}
