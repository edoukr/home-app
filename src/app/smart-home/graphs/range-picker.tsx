"use client";

import { useRef, useState } from "react";
import { dateText } from "@/lib/dates";

type Props = {
  /** The custom range shown now, or nulls. */
  start: string | null;
  end: string | null;
  today: string;
  /** Where the back link goes, kept in the address. */
  from: string | null;
};

/** One day to pick: our own he-IL text on a button, the native picker only to pick. */
function DayField({ name, label, value, today, onPick }: { name: string; label: string; value: string; today: string; onPick: (v: string) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="field hg-day">
      <span>{label}</span>
      <input type="hidden" name={name} value={value} />
      <button type="button" className="chip-btn" data-testid={`range-${name}`} onClick={() => picker.current?.showPicker?.()}>
        {dateText(value, today)}
      </button>
      <input
        ref={picker}
        type="date"
        className="date-picker"
        aria-label={label}
        tabIndex={-1}
        value={value}
        max={today}
        onChange={(e) => e.target.value && onPick(e.target.value)}
      />
    </div>
  );
}

/** "טווח אחר": any days, from and to. A plain form: the page reads `start` and `end`. */
export function RangePicker({ start, end, today, from }: Props) {
  const [open, setOpen] = useState(start !== null);
  const [first, setFirst] = useState(start ?? today);
  const [last, setLast] = useState(end ?? today);

  if (!open) {
    return (
      <button type="button" className="text-button hg-other" onClick={() => setOpen(true)}>
        טווח אחר
      </button>
    );
  }
  return (
    <form className="hg-range" action="/smart-home/graphs" method="get" aria-label="טווח אחר">
      {from && <input type="hidden" name="from" value={from} />}
      <DayField name="start" label="מ-" value={first} today={today} onPick={setFirst} />
      <DayField name="end" label="עד" value={last} today={today} onPick={setLast} />
      <button type="submit" className="button">הצגה</button>
    </form>
  );
}
