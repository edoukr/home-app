"use client";

import { useEffect, useRef, useState } from "react";
import { formatDegrees, stepTemperature, tapText, type AcView, type Command, type LightView, type Tap } from "@/lib/smart-home";

export type Send = (cmd: Command) => void;

const BRIGHTNESS_DELAY_MS = 400;

/**
 * The status line of a row: "שולח…", "מחכה למכשיר…", "בוצע ✓", "לא הגיב".
 * A failed tap gets a "שוב" button that sends it again.
 */
export function TapLine({ tap, fallback, send }: { tap: Tap | undefined; fallback: string; send: Send }) {
  return (
    <>
      <small className="ha-tap" data-phase={tap?.phase} role={tap ? "status" : undefined}>
        {tap ? tapText(tap) : fallback}
      </small>
      {tap?.phase === "failed" && (
        <button type="button" className="text-button ha-retry" onClick={() => send(tap.cmd)}>
          שוב
        </button>
      )}
    </>
  );
}

export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      className="ha-switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
    >
      <span aria-hidden="true" />
    </button>
  );
}

export function LightRow({ light, room, send, tap }: { light: LightView; room: string; send: Send; tap?: Tap }) {
  const label = `${room}: ${light.name}`;
  const [level, setLevel] = useState(light.brightness ?? 100);
  // While the finger moves, show the slider's own value; send it once it rests.
  const [sliding, setSliding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const shown = sliding ? level : (light.brightness ?? level);

  useEffect(() => () => clearTimeout(timer.current), []);

  const slide = (value: number) => {
    setLevel(value);
    setSliding(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setSliding(false);
      send({ kind: "light.brightness", entity: light.id, value });
    }, BRIGHTNESS_DELAY_MS);
  };

  return (
    <li className="ha-row ha-light" data-testid="light" data-on={light.on}>
      <span className="ha-info">
        <strong>{light.name}</strong>
        <TapLine
          tap={tap}
          fallback={!light.available ? "לא מחובר" : light.on ? (light.brightness ? `${light.brightness}%` : "דולק") : "כבוי"}
          send={send}
        />
      </span>
      <Switch
        on={light.on}
        label={label}
        disabled={!light.available}
        onChange={(on) => send({ kind: on ? "light.on" : "light.off", entity: light.id })}
      />
      {light.on && light.dimmable && light.available && (
        <input
          type="range"
          className="ha-range"
          min={1}
          max={100}
          value={shown}
          aria-label={`עוצמה: ${label}`}
          aria-valuetext={`${shown}%`}
          onChange={(e) => slide(Number(e.target.value))}
        />
      )}
    </li>
  );
}

export function AcRow({ ac, room, send, tap }: { ac: AcView; room: string; send: Send; tap?: Tap }) {
  const label = `${room}: ${ac.name}`;
  const temp = (direction: 1 | -1) => send({ kind: "ac.temp", entity: ac.id, value: stepTemperature(ac, direction) });
  const modeLabel = ac.modes.find((m) => m.value === ac.mode)?.label;
  return (
    <li className="ha-row ha-ac" data-testid="ac" data-on={ac.on}>
      <span className="ha-info">
        <strong>{ac.name}</strong>
        <TapLine tap={tap} fallback={!ac.available ? "לא מחובר" : ac.on ? (modeLabel ?? "דולק") : "כבוי"} send={send} />
      </span>
      <Switch
        on={ac.on}
        label={label}
        disabled={!ac.available}
        onChange={(on) => send({ kind: on ? "ac.on" : "ac.off", entity: ac.id })}
      />
      {ac.on && (
        <div className="ha-ac-controls">
          <div className="meal-stepper" role="group" aria-label={`טמפרטורה: ${label}`}>
            <button type="button" className="step-btn" aria-label="להוריד מעלה" disabled={ac.target !== null && ac.target <= ac.min} onClick={() => temp(-1)}>
              −
            </button>
            <output aria-live="polite">{ac.target === null ? "—" : formatDegrees(ac.target)}</output>
            <button type="button" className="step-btn" aria-label="להעלות מעלה" disabled={ac.target !== null && ac.target >= ac.max} onClick={() => temp(1)}>
              +
            </button>
          </div>
          {ac.modes.length > 0 && (
            <div className="chips" role="group" aria-label={`מצב: ${label}`}>
              <small className="ha-label" aria-hidden="true">מצב</small>
              {ac.modes.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  className="chip-btn"
                  aria-pressed={ac.mode === m.value}
                  onClick={() => send({ kind: "ac.mode", entity: ac.id, value: m.value })}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
          {ac.fans.length > 0 && (
            <div className="chips" role="group" aria-label={`מאוורר: ${label}`}>
              <small className="ha-label" aria-hidden="true">מאוורר</small>
              {ac.fans.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  className="chip-btn"
                  aria-pressed={ac.fan === f.value}
                  onClick={() => send({ kind: "ac.fan", entity: ac.id, value: f.value })}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
