"use client";

import { useEffect, useRef, useState } from "react";
import {
  applyCommand,
  FAILURE_TEXT,
  lightsOnText,
  stepTemperature,
  formatDegrees,
  type AcView,
  type Command,
  type Failure,
  type LightView,
  type SmartHomeResult,
  type SmartHomeView,
} from "@/lib/smart-home";
import { smartHomeAction } from "./actions";

const POLL_MS = 10_000;
const BRIGHTNESS_DELAY_MS = 400;

type Send = (cmd: Command) => void;

export function SmartHome({ initial }: { initial: SmartHomeView }) {
  const [view, setView] = useState(initial);
  const [error, setError] = useState<Failure | null>(null);
  // Bumped on every tap: a poll that started before it is older than what the tap shows.
  const generation = useRef(0);

  const take = (res: SmartHomeResult, gen: number) => {
    if (gen !== generation.current) return;
    if (res.ok) {
      setView(res.view);
      setError(null);
    } else {
      setError(res.reason);
    }
  };

  const send: Send = (cmd) => {
    const gen = ++generation.current;
    setView((v) => applyCommand(v, cmd));
    smartHomeAction(cmd).then(
      (res) => take(res, gen),
      () => take({ ok: false, reason: "down" }, gen),
    );
  };

  useEffect(() => {
    const poll = () => {
      if (document.visibilityState !== "visible") return;
      const gen = generation.current;
      fetch("/api/smart-home", { cache: "no-store" })
        .then((r) => r.json() as Promise<SmartHomeResult>)
        .then(
          (res) => take(res, gen),
          () => take({ ok: false, reason: "down" }, gen),
        );
    };
    const timer = setInterval(poll, POLL_MS);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, []);

  return (
    <div className="ha">
      {error && (
        <p className="error" role="alert" data-testid="ha-error">
          <strong>{FAILURE_TEXT[error].title}</strong> {FAILURE_TEXT[error].hint}
        </p>
      )}

      <p className="ha-status" data-testid="lights-on">
        {lightsOnText(view.lightsOn)}
      </p>
      {view.temperatures.length > 0 && (
        <ul className="ha-temps" aria-label="טמפרטורות">
          {view.temperatures.map((t) => (
            <li key={t.id}>
              <span>{t.name}</span>
              <strong>{t.value}</strong>
            </li>
          ))}
        </ul>
      )}

      {view.scripts.length > 0 && (
        <section aria-labelledby="ha-scripts">
          <h2 className="section-title" id="ha-scripts">
            תרחישים
          </h2>
          <div className="ha-scripts">
            {view.scripts.map((s) => (
              <button
                key={s.id}
                type="button"
                className="ha-script"
                disabled={!s.available}
                aria-busy={s.running}
                onClick={() => send({ kind: "script.run", entity: s.id })}
              >
                <strong>{s.name}</strong>
                {s.running && <small>רץ עכשיו</small>}
              </button>
            ))}
          </div>
        </section>
      )}

      {view.rooms.map((room) => (
        <section key={room.key} className="ha-room" aria-labelledby={`ha-room-${room.key}`}>
          <h2 className="section-title" id={`ha-room-${room.key}`}>
            {room.name}
          </h2>
          <ul className="ha-list">
            {room.lights.map((l) => (
              <LightRow key={l.id} light={l} room={room.name} send={send} />
            ))}
            {room.acs.map((a) => (
              <AcRow key={a.id} ac={a} room={room.name} send={send} />
            ))}
          </ul>
        </section>
      ))}

      {view.automations.length > 0 && (
        <section aria-labelledby="ha-automations">
          <h2 className="section-title" id="ha-automations">
            אוטומציות
          </h2>
          <ul className="ha-list">
            {view.automations.map((a) => (
              <li key={a.id} className="ha-row" data-testid="automation">
                <span className="ha-info">
                  <strong>{a.name}</strong>
                  <small>רץ לאחרונה: {a.last}</small>
                </span>
                <button
                  type="button"
                  className="text-button"
                  disabled={!a.available}
                  aria-label={`הרצה עכשיו: ${a.name}`}
                  onClick={() => send({ kind: "automation.trigger", entity: a.id })}
                >
                  הרצה
                </button>
                <Switch
                  on={a.on}
                  label={a.name}
                  disabled={!a.available}
                  onChange={(on) => send({ kind: on ? "automation.on" : "automation.off", entity: a.id })}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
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

function LightRow({ light, room, send }: { light: LightView; room: string; send: Send }) {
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
        <small>{!light.available ? "לא מחובר" : light.on ? (light.brightness ? `${light.brightness}%` : "דולק") : "כבוי"}</small>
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

function AcRow({ ac, room, send }: { ac: AcView; room: string; send: Send }) {
  const label = `${room}: ${ac.name}`;
  const temp = (direction: 1 | -1) => send({ kind: "ac.temp", entity: ac.id, value: stepTemperature(ac, direction) });
  const modeLabel = ac.modes.find((m) => m.value === ac.mode)?.label;
  return (
    <li className="ha-row ha-ac" data-testid="ac" data-on={ac.on}>
      <span className="ha-info">
        <strong>{ac.name}</strong>
        <small>{!ac.available ? "לא מחובר" : ac.on ? modeLabel : "כבוי"}</small>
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
