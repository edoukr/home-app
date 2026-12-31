"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { POLL_MS, shouldPoll } from "@/lib/shopping-poll";
import {
  addStatusText,
  checkedCount,
  ERRORS,
  countText,
  finishSummary,
  goneLineText,
  lineCount,
  lineLabel,
  lineSub,
  showStoreHeadings,
  suggestNames,
  toggleLine,
  type AddResult,
  type Line,
  type Section,
} from "@/lib/shopping";
import { attempt } from "@/lib/save-failed";
import { useSaveFailed } from "../save-failed-toast";
import { addLineAction, checkLineAction, finishAction, saveBoughtAction, undoAction } from "./actions";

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
    </li>
  );
}

/** The sheet of one store: how many go back to stock, what we paid. */
function FinishSheet({ section, onDone, onCancel, onSettled }: { section: Section; onDone: (undoId: string, bought: string[]) => void; onCancel: () => void; onSettled: (message: string) => void }) {
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  // Re-read the list on open: the other phone may have ticked or finished already.
  useEffect(() => {
    router.refresh();
  }, [router]);
  function submit() {
    startTransition(async () => {
      const result = await finishAction(section.storeId, amount);
      if (result.ok) onDone(result.undoId, result.bought);
      else {
        // The other phone saved this trip: the sheet goes away with the refresh, so the message goes to the toast.
        if (result.error === ERRORS.nothing) onSettled(result.error);
        else setError(result.error);
        router.refresh();
      }
    });
  }
  return (
    <form action={submit} className="shop-sheet" role="group" aria-label={`סיום קניות: ${section.title}`}>
      {finishSummary(section).map((text) => <strong key={text}>{text}</strong>)}
      <label className="field">
        <span>כמה שילמנו? (₪, לא חובה)</span>
        <input name="amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!!error} autoFocus />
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
function AddBox({ suggestions, status, onResult, onFocusChange }: { suggestions: string[]; status: string; onResult: (result: AddResult) => void; onFocusChange: (focused: boolean) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const matches = suggestNames(name, suggestions);
  function add(text: string) {
    startTransition(async () => {
      const result = await addLineAction(text);
      onResult(result);
      if (result.ok) {
        setName("");
        setError("");
      } else setError(result.error);
    });
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    add(name);
  }
  return (
    <form onSubmit={submit} className="field" role="search" aria-label="הוספה לרשימה">
      {matches.length > 0 && (
        <div className="chips" role="group" aria-label="הצעות">
          {matches.map((n) => (
            <button key={n} type="button" className="chip-btn" aria-label={`להוסיף לרשימה: ${n}`} onClick={() => add(n)}>
              {n}
            </button>
          ))}
        </div>
      )}
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="מה להוסיף לרשימה?"
        aria-label="הוספה לרשימה"
        aria-invalid={!!error}
        autoComplete="off"
        enterKeyHint="done"
        disabled={pending}
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
      />
      {error && <small className="field-error" role="alert">{error}</small>}
      {status && <small className="field-hint" role="status">{status}</small>}
    </form>
  );
}

/** After shopping: offer to keep the bought one-offs in the pantry (all ticked, one tap to save). */
function SaveOffer({ names, onClose }: { names: string[]; onClose: () => void }) {
  // Nothing is pre-ticked: the user chooses what to keep.
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="shop-sheet"
      role="group"
      aria-label="לשמור במלאי?"
      action={() =>
        startTransition(async () => {
          await saveBoughtAction(picked);
          onClose();
        })
      }
    >
      <strong>לשמור במלאי?</strong>
      {names.map((n) => (
        <label key={n} className="shop-pick">
          <input type="checkbox" checked={picked.includes(n)} onChange={(e) => setPicked(e.target.checked ? [...picked, n] : picked.filter((x) => x !== n))} />
          <span>{n}</span>
        </label>
      ))}
      <div className="sug-actions">
        <button type="submit" className="button" disabled={pending || picked.length === 0}>{pending ? "שומר…" : "שמירה במלאי"}</button>
        <button type="button" className="button button-quiet" onClick={onClose}>לא עכשיו</button>
      </div>
    </form>
  );
}

/** The shopping list: tick in the store, finish per store, undo for a few seconds. */
export function ShoppingList({ sections, empty, recent = [], suggestions = [] }: { sections: Section[]; /** Pantry and recent names for the add box. */ suggestions?: string[]; /** Names bought lately, not on the list. */ recent?: string[]; /** What to say when the list is empty. */ empty: { title: string; hint: string } }) {
  const router = useRouter();
  const [shown, tickNow] = useOptimistic(sections, (current, key: string) => toggleLine(current, key));
  const [saving, startTransition] = useTransition();
  const [openStore, setOpenStore] = useState<string | null>(null);
  const [undo, setUndo] = useState<string | null>(null);
  const [offer, setOffer] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [adding, setAdding] = useState(false);
  const [gone, setGone] = useState("");
  const [failToast, fail] = useSaveFailed();
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(hideTimer.current), []);
  const headings = showStoreHeadings(shown);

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

  // Quiet refresh every 10 seconds while the list is on screen, so the other phone's ticks show up (#778).
  // Not while a sheet or the add box is in use, and the next poll after a tick is skipped.
  const typing = useRef(false);
  const lastTick = useRef<number | null>(null);
  const state = useRef({ busy: false, saving: false });
  const busy = openStore !== null || offer.length > 0;
  useEffect(() => {
    state.current = { busy, saving };
  }, [busy, saving]);
  useEffect(() => {
    const id = setInterval(() => {
      const s = state.current;
      const open = shouldPoll({ visible: document.visibilityState === "visible", focused: document.hasFocus(), busy: s.busy || typing.current, saving: s.saving, lastActionAt: lastTick.current, now: Date.now() });
      if (open) router.refresh();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [router]);

  // What the last add did, for about 3 seconds.
  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(""), 3000);
    return () => clearTimeout(t);
  }, [status]);
  // The note about a line the other phone removed, for about 5 seconds.
  useEffect(() => {
    if (!gone) return;
    const t = setTimeout(() => setGone(""), 5000);
    return () => clearTimeout(t);
  }, [gone]);
  const added = (result: AddResult) => setStatus(result.ok ? addStatusText(result) : "");

  const tick = (line: Line): void =>
    startTransition(async () => {
      // Starting the next trip closes the last trip's undo toast: it would sit on the finish button (#1038).
      setUndo(null);
      lastTick.current = Date.now();
      tickNow(line.key);
      const sent = await attempt(() => checkLineAction(line.key, !line.checked));
      if (!sent.ok) {
        // No signal: the optimistic tick rolls back when this transition ends; say which tap was lost.
        fail(lineLabel(line), () => tick(line));
        return;
      }
      if (!sent.value) {
        setGone(goneLineText(line));
        router.refresh();
      }
    });

  return (
    <>
      <AddBox suggestions={suggestions} status={status} onResult={added} onFocusChange={(f) => {
        typing.current = f;
        // Hide a moment after blur: a tap on a list row blurs first, and the list must not jump before the tap lands.
        clearTimeout(hideTimer.current);
        if (f) setAdding(true);
        else hideTimer.current = setTimeout(() => setAdding(false), 400);
      }} />
      {recent.length > 0 && (adding || shown.length === 0) && (
        <>
        <p className="field-hint recent-label" id="recent-label">קנינו לאחרונה:</p>
        <div className="chips" role="group" aria-label="נקנו לאחרונה">
          {recent.map((n) => (
            <button
              key={n}
              type="button"
              className="chip-btn"
              onMouseDown={(e) => e.preventDefault()}
              aria-label={`להחזיר לרשימה: ${n}`}
              onClick={() =>
                startTransition(async () => {
                  added(await addLineAction(n));
                })
              }
            >
              {n}
            </button>
          ))}
        </div>
        </>
      )}
      {shown.length === 0 && (
        <p className="empty-line" data-testid="shop-empty">
          <strong>{empty.title}</strong>
          {empty.hint && <span> {empty.hint}</span>}
        </p>
      )}
      {!headings && shown.length > 0 && <p className="field-hint" data-testid="shop-count">{countText(lineCount(shown))}</p>}
      <div data-testid="shopping-list">
        {shown.map((s) => {
          const ticked = checkedCount(s);
          return (
            <section
              key={s.storeId}
              {...(headings ? { "aria-labelledby": `store-${s.storeId}` } : { "aria-label": "רשימת קניות" })}
              className="shop-store"
              data-testid={`store-${s.title}`}
            >
              {headings && (
                <h2 id={`store-${s.storeId}`} className="shop-store-title">
                  {s.title}
                </h2>
              )}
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
                  onSettled={(message) => {
                    setOpenStore(null);
                    setGone(message);
                  }}
                  onDone={(u, bought) => {
                    setOpenStore(null);
                    setUndo(u);
                    setOffer(bought);
                  }}
                />
              ) : (
                ticked > 0 && (
                  <div className="shop-finish">
                    <button type="button" className="button" onClick={() => {
                        setUndo(null);
                        setOpenStore(s.storeId);
                      }}>
                      {headings ? `סיימנו קניות · ${s.title} (${ticked})` : `סיימנו קניות (${ticked})`}
                    </button>
                  </div>
                )
              )}
            </section>
          );
        })}
      </div>
      {/* The undo toast stays until acted on, so the save offer shows beside it. */}
      {offer.length > 0 && <SaveOffer key={offer.join("|")} names={offer} onClose={() => setOffer([])} />}
      {failToast}
      {gone && (
        <div className="toast" role="status" data-testid="gone-toast">
          <span>{gone}</span>
          <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setGone("")}>✕</button>
        </div>
      )}
      {undo && (
        <div className="toast" role="status">
          <span>הקנייה נשמרה</span>
          <button
            type="button"
            className="toast-btn"
            onClick={() => {
              const u = undo;
              setUndo(null);
              setOffer([]);
              startTransition(async () => {
                await undoAction(u);
              });
            }}
          >
            ביטול
          </button>
          <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setUndo(null)}>✕</button>
        </div>
      )}
    </>
  );
}
