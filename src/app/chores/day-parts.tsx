"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { DayLogRow } from "@/lib/chores";
import { doneOnAction, restoreLogAction, undoLogAction } from "./actions";

type MoneyToast = { text: string; undone: unknown; logId: string };

/** "נעשה": one line per log, with "ביטול". */
export function DayLogList({
  logs,
  title,
  empty,
  onUndo,
}: {
  logs: DayLogRow[];
  title?: string;
  empty?: string;
  onUndo?: (log: DayLogRow) => void;
}) {
  const [gone, setGone] = useState<string[]>([]);
  const [toast, setToast] = useState<MoneyToast | null>(null);
  const [, startTransition] = useTransition();
  const router = useRouter();
  const shown = logs.filter((l) => !gone.includes(l.id));

  function undo(log: DayLogRow) {
    setGone((g) => [...g, log.id]);
    setToast(null);
    onUndo?.(log);
    startTransition(async () => {
      const result = await undoLogAction(log.id, log.name);
      // Money went with it: say so, with a way back.
      if (result) setToast({ ...result, logId: log.id });
    });
  }

  function bringBack(t: MoneyToast) {
    setToast(null);
    startTransition(async () => {
      await restoreLogAction(t.undone);
      setGone((g) => g.filter((id) => id !== t.logId));
      router.refresh();
    });
  }

  return (
    <section aria-label={title ?? "נעשה"} data-testid="day-logs">
      {title && shown.length > 0 && <h2 className="section-title">{title}</h2>}
      {shown.length === 0 && empty && <p className="day-empty" data-testid="day-empty">{empty}</p>}
      {shown.length > 0 && (
        <ul className="day-log-list">
          {shown.map((l) => (
            <li key={l.id} className="day-log" data-testid="day-log">
              <span className="chore-info">
                <span className="chore-name">{l.name}</span>
              </span>
              <button type="button" className="text-button" aria-label={`ביטול: ${l.name}`} onClick={() => undo(l)}>
                ביטול
              </button>
            </li>
          ))}
        </ul>
      )}
      {toast && (
        <>
          <div className="toast-spacer" aria-hidden="true" />
          <div className="toast" role="status" data-testid="undo-toast">
            <span>{toast.text}</span>
            <button type="button" className="toast-btn" onClick={() => bringBack(toast)}>ביטול</button>
            <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setToast(null)}>✕</button>
          </div>
        </>
      )}
    </section>
  );
}

/** Past day: the logs, and a way to add something that was done but not marked. */
export function PastView({ day, logs, choices }: { day: string; logs: DayLogRow[]; choices: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();

  function add(id: string) {
    setOpen(false);
    startTransition(async () => {
      await doneOnAction(id, day);
    });
  }

  return (
    <>
      <DayLogList logs={logs} empty="לא סומן כלום ביום הזה." />
      <div className="day-add">
        <button type="button" className="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          נעשה עוד משהו ביום הזה
        </button>
        {open && (
          <ul className="day-choices" data-testid="day-choices">
            {choices.map((c) => (
              <li key={c.id}>
                <button type="button" className="day-choice" onClick={() => add(c.id)}>
                  {c.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/** Future day: what is expected if nothing else is done. No done buttons. */
export function FutureView({ expected, shabbat }: { expected: { id: string; name: string; sub: string }[]; shabbat: boolean }) {
  return (
    <section aria-label="צפוי" data-testid="day-expected">
      {expected.length > 0 && <h2 className="section-title">צפוי</h2>}
      {expected.length > 0 && (
        <ul className="day-expected">
          {expected.map((e) => (
            <li key={e.id} data-testid="expected-row">
              <span>{e.name}</span>
              {e.sub && <small className="chore-sub">{e.sub}</small>}
            </li>
          ))}
        </ul>
      )}
      {expected.length === 0 && <p className="day-empty">{shabbat ? "שבת." : "אין משהו צפוי ליום הזה."}</p>}
    </section>
  );
}
