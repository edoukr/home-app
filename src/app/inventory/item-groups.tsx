"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { bulkDeleteQuestion, needsBulkConfirm, selectedText } from "@/lib/inventory";
import { matchesSearch } from "@/lib/inventory-search";
import { deleteItemsAction } from "./actions";
import { addStatusText } from "@/lib/shopping";
import { addLineAction } from "./shopping/actions";
import { BottomAction } from "@/app/bottom-action";
import { ItemRow, type RowData } from "./item-row";

export type RowGroup = { key: string; rows: RowData[] };

/** The search box, then `children` (the "אולי נגמר?" block), then the grouped list. Search is first (#785). Typing filters by name; empty keeps the groups. "בחירה" picks rows for bulk actions. */
export function ItemGroups({ groups, children }: { groups: RowGroup[]; children?: ReactNode }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [pending, startTransition] = useTransition();
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const typed = query.trim();
  const shown = groups
    .map((g) => ({ ...g, rows: g.rows.filter((r) => matchesSearch(r.name, query)) }))
    .filter((g) => g.rows.length > 0);
  const shownIds = shown.flatMap((g) => g.rows.map((r) => r.id));
  const allPicked = shownIds.length > 0 && shownIds.every((id) => picked.has(id));
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
    setAsking(false);
  };
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
    setAsking(false);
  };
  const deletePicked = () =>
    startTransition(async () => {
      const result = await deleteItemsAction([...picked]);
      stopSelecting();
      // The page shows the toast from the URL, so it also survives an emptied pantry.
      if (result.undoId) {
        const next = new URLSearchParams(window.location.search);
        next.set("undo", result.undoId);
        next.set("gone", result.text);
        router.replace(`${pathname}?${next.toString()}`, { scroll: false });
      }
    });
  return (
    <>
      <div className="inv-search">
        <button type="button" className="chip-btn" aria-pressed={selecting} onClick={() => (selecting ? stopSelecting() : setSelecting(true))}>
          {selecting ? "סיום בחירה" : "בחירה"}
        </button>
        <input type="search" aria-label="חיפוש במלאי" placeholder="חיפוש במלאי" value={query} onChange={(e) => {
          setQuery(e.target.value);
          setStatus("");
        }} autoComplete="off" />
      </div>
      {selecting && (
        <div className="inv-select-info">
          <p role="status" data-testid="picked-count">{selectedText(picked.size)}</p>
          <button type="button" className="text-button" disabled={shownIds.length === 0} onClick={() => setPicked(allPicked ? new Set() : new Set([...picked, ...shownIds]))}>
            {allPicked ? "ניקוי הבחירה" : "בחירת הכול"}
          </button>
        </div>
      )}
      {children}
      {shown.length === 0 && (
        <div className="empty" data-testid="no-match">
          <p>לא נמצא פריט בשם הזה</p>
          {typed && (
            <div className="sug-actions">
              <button
                type="button"
                className="button"
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await addLineAction(typed);
                    setStatus(!result.ok ? result.error : result.already ? addStatusText(result) : "נוסף לרשימה");
                  })
                }
              >
                הוספה לרשימת הקניות: {typed}
              </button>
              <Link className="button button-quiet" href={`/inventory/new?name=${encodeURIComponent(typed)}&from=${encodeURIComponent("/inventory")}`}>
                פריט חדש במלאי: {typed} ←
              </Link>
            </div>
          )}
          {status && <p role="status" data-testid="add-status">{status}</p>}
        </div>
      )}
      {shown.map((g) => (
        <section key={g.key} aria-labelledby={`group-${g.key}`}>
          <h2 id={`group-${g.key}`} className="section-title">{g.key} ({g.rows.length})</h2>
          <ul className="inv-list">
            {g.rows.map((r) => (
              <ItemRow key={r.id} item={r} pick={selecting ? { checked: picked.has(r.id), onToggle: () => toggle(r.id) } : undefined} />
            ))}
          </ul>
        </section>
      ))}
      {selecting ? (
        <div className="bottom-action" role="region" aria-label="פעולות על הנבחרים">
          {asking ? (
            <div className="confirm-inline" role="alertdialog" aria-label="אישור מחיקה">
              <strong>{bulkDeleteQuestion(picked.size)}</strong>
              <button type="button" className="button button-danger" disabled={pending} onClick={deletePicked}>כן, למחוק</button>
              <button type="button" className="text-button" onClick={() => setAsking(false)}>לא, להשאיר</button>
            </div>
          ) : (
            <button type="button" className="button button-danger" disabled={picked.size === 0 || pending} onClick={() => (needsBulkConfirm(picked.size) ? setAsking(true) : deletePicked())}>
              {`מחיקה (${picked.size})`}
            </button>
          )}
        </div>
      ) : (
        <BottomAction href="/inventory/new">+ פריט</BottomAction>
      )}
    </>
  );
}
