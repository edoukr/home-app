"use client";

import type { CSSProperties, PointerEvent } from "react";
import { useState } from "react";
import {
  bandAt,
  indexAt,
  LIGHT_LABELS,
  linePath,
  modeLabel,
  type Band,
  type HistoryView,
  type LineChart,
  type Tick,
  type TimelineRow,
} from "@/lib/smart-home-history";

/** The line charts' drawing box. Lines keep 2px whatever the phone's width (non-scaling stroke). */
const W = 300;
const H = 120;

type Cursor = number | null;
type Pick = (fraction: number) => void;

/** Where a finger is across a plot, 0 at the start of time (left) to 1 at now (right). */
function fractionOf(e: PointerEvent<HTMLElement>): number {
  const box = e.currentTarget.getBoundingClientRect();
  return (e.clientX - box.left) / box.width;
}

/**
 * A plot a finger can read: tap or drag sideways to move the shared cursor.
 * `pan-y` keeps the page scrolling up and down.
 */
function Plot({ pick, className, children, label }: { pick: Pick; className: string; children: React.ReactNode; label: string }) {
  return (
    <div
      className={className}
      role="img"
      aria-label={label}
      onPointerDown={(e) => pick(fractionOf(e))}
      onPointerMove={(e) => {
        if (e.buttons > 0 || e.pointerType === "mouse") pick(fractionOf(e));
      }}
    >
      {children}
    </div>
  );
}

function XAxis({ ticks }: { ticks: Tick[] }) {
  return (
    <div className="hg-x" aria-hidden="true">
      {ticks.map((t) => (
        <span key={t.at} style={{ left: `${t.at * 100}%` }}>
          {t.label}
        </span>
      ))}
    </div>
  );
}

function CursorLine({ at }: { at: number | null }) {
  return at === null ? null : <span className="hg-cursor" style={{ left: `${at * 100}%` }} aria-hidden="true" />;
}

function LineGraph({ chart, view, cursor, pick }: { chart: LineChart; view: HistoryView; cursor: Cursor; pick: Pick }) {
  const at = cursor === null ? null : cursor / (view.times.length - 1);
  return (
    <section aria-labelledby={`hg-${chart.key}`} data-testid="line-chart">
      <h2 className="section-title" id={`hg-${chart.key}`}>
        {chart.title}
      </h2>
      <ul className="hg-legend">
        {chart.series.map((s) => {
          const value = cursor === null ? s.last : s.texts[cursor];
          return (
            <li key={s.id} data-testid="series" style={{ "--c": `var(--series-${s.slot})` } as CSSProperties}>
              <span className="hg-swatch" aria-hidden="true" />
              <strong>{s.name}</strong>
              <span className="hg-value" data-testid="series-value">
                {value ?? "אין נתון"}
              </span>
              {cursor === null && s.low !== null && s.low !== s.high && (
                <small>
                  <bdi dir="ltr">
                    {s.low}–{s.high}
                  </bdi>
                </small>
              )}
            </li>
          );
        })}
      </ul>
      <div className="hg-frame" dir="ltr">
        <Plot pick={pick} className="hg-plot" label={`${chart.title} לאורך זמן`}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
            {chart.yTicks.map((t) => (
              <line key={t.at} className="hg-grid" x1={0} x2={W} y1={H - t.at * H} y2={H - t.at * H} vectorEffect="non-scaling-stroke" />
            ))}
            {chart.series.map((s) => (
              <path
                key={s.id}
                d={linePath(s.values, chart.min, chart.max, W, H)}
                className="hg-line"
                style={{ stroke: `var(--series-${s.slot})` }}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {chart.yTicks.map((t) => (
            <span key={t.at} className="hg-y" style={{ bottom: `${t.at * 100}%` }} aria-hidden="true">
              {t.label}
            </span>
          ))}
          <CursorLine at={at} />
        </Plot>
        <XAxis ticks={view.xTicks} />
      </div>
    </section>
  );
}

function Bands({ bands }: { bands: Band[] }) {
  return bands.map((b) => (
    <span
      key={b.from}
      className="hg-band"
      data-value={b.value}
      style={{ left: `${b.from * 100}%`, width: `${(b.to - b.from) * 100}%` }}
    />
  ));
}

function Timeline({
  row,
  view,
  cursor,
  pick,
  label,
}: {
  row: TimelineRow;
  view: HistoryView;
  cursor: Cursor;
  pick: Pick;
  label: (value: string) => string;
}) {
  const at = cursor === null ? null : cursor / (view.times.length - 1);
  const value = at === null ? null : bandAt(row.bands, at);
  return (
    <li className="hg-row" data-testid="timeline">
      <span className="hg-row-name">
        <strong>{row.name}</strong>
        {at !== null && <small data-testid="timeline-value">{value === null ? "אין נתון" : label(value)}</small>}
      </span>
      <div className="hg-frame" dir="ltr">
        <Plot pick={pick} className="hg-track" label={`${row.name} לאורך זמן`}>
          <Bands bands={row.bands} />
          <CursorLine at={at} />
        </Plot>
      </div>
    </li>
  );
}

export function Graphs({ view }: { view: HistoryView }) {
  const [cursor, setCursor] = useState<Cursor>(null);
  const pick: Pick = (fraction) => setCursor(indexAt(fraction, view.times.length));
  const nothing = view.charts.length === 0 && view.lights.length === 0 && view.acs.length === 0;

  if (nothing) {
    return (
      <div className="empty" data-testid="graphs-empty">
        <strong>אין עדיין מה להראות</strong>
      </div>
    );
  }

  return (
    <div className="hg">
      <p className="hg-when" role="status" data-testid="graphs-when">
        <strong>{cursor !== null ? view.times[cursor] : view.live ? "עכשיו" : view.times.at(-1)}</strong>
        {cursor !== null && (
          <button type="button" className="text-button" onClick={() => setCursor(null)}>
            {view.live ? "חזרה לעכשיו" : "חזרה לסוף"}
          </button>
        )}
      </p>
      {view.since && (
        <p className="hg-since" data-testid="graphs-since">
          {view.since}
        </p>
      )}

      {view.charts.map((c) => (
        <LineGraph key={c.key} chart={c} view={view} cursor={cursor} pick={pick} />
      ))}

      {view.acs.length > 0 && (
        <section aria-labelledby="hg-acs">
          <h2 className="section-title" id="hg-acs">
            מזגנים
          </h2>
          <ul className="hg-rows">
            {view.acs.map((r) => (
              <Timeline key={r.id} row={r} view={view} cursor={cursor} pick={pick} label={modeLabel} />
            ))}
          </ul>
          <div className="hg-frame" dir="ltr">
            <XAxis ticks={view.xTicks} />
          </div>
          <ul className="hg-key" aria-label="מצבי מזגן">
            {view.acModes.map((m) => (
              <li key={m}>
                <span className="hg-band" data-value={m} aria-hidden="true" />
                {modeLabel(m)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {view.lights.length > 0 && (
        <section aria-labelledby="hg-lights">
          <h2 className="section-title" id="hg-lights">
            אורות
          </h2>
          {view.lights.map((g) => (
            <div key={g.room} className="hg-group">
              <h3>{g.room}</h3>
              <ul className="hg-rows">
                {g.rows.map((r) => (
                  <Timeline key={r.id} row={r} view={view} cursor={cursor} pick={pick} label={(v) => LIGHT_LABELS[v] ?? v} />
                ))}
              </ul>
            </div>
          ))}
          <div className="hg-frame" dir="ltr">
            <XAxis ticks={view.xTicks} />
          </div>
          <ul className="hg-key" aria-label="מצבי אור">
            {Object.entries(LIGHT_LABELS).map(([value, name]) => (
              <li key={value}>
                <span className="hg-band" data-value={value} aria-hidden="true" />
                {name}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
