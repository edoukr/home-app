"use client";

import { useEffect, useRef, useState } from "react";
import {
  CONFIRM_MS,
  CONFIRM_POLL_MS,
  DONE_MS,
  FAILURE_TEXT,
  isApplied,
  onNowItems,
  roomSummary,
  stepTemperature,
  formatDegrees,
  tapText,
  turnAllOffCommands,
  turnBackOnCommands,
  turnedOffText,
  UNDO_MS,
  withTaps,
  type AcView,
  type Command,
  type Failure,
  type LightView,
  type OnNowItem,
  type RoomKey,
  type SmartHomeResult,
  type SmartHomeView,
  type Tap,
} from "@/lib/smart-home";
import { smartHomeAction } from "./actions";
import { reloadIfNewVersion } from "../new-version";

const POLL_MS = 10_000;
const BRIGHTNESS_DELAY_MS = 400;

type Send = (cmd: Command) => void;
type Taps = Readonly<Record<string, Tap>>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function readHouse(): Promise<SmartHomeResult> {
  return fetch("/api/smart-home", { cache: "no-store" })
    .then((r) => r.json() as Promise<SmartHomeResult>)
    .catch(() => ({ ok: false, reason: "down" }) as const);
}

/**
 * The status line of a row: "שולח…", "מחכה למכשיר…", "בוצע ✓", "לא הגיב".
 * A failed tap gets a "שוב" button that sends it again.
 */
function TapLine({ tap, fallback, send }: { tap: Tap | undefined; fallback: string; send: Send }) {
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

export function SmartHome({ initial }: { initial: SmartHomeView }) {
  // The house as Home Assistant last said. Taps on their way are drawn over it (withTaps).
  const [house, setView] = useState(initial);
  const [error, setError] = useState<Failure | null>(null);
  // One tap per device: the last one. Each tap has a number, so an older one never writes over a newer.
  const [taps, setTaps] = useState<Taps>({});
  const latest = useRef<Record<string, number>>({});
  const seq = useRef(0);
  // Bumped on every tap: a poll that started before it is older than what the tap shows.
  const generation = useRef(0);
  const view = withTaps(house, Object.values(taps));
  // The room open on the page (null: the house), and what "לכבות הכול" turned off, for "ביטול".
  const [open, setOpen] = useState<RoomKey | null>(null);
  const [undo, setUndo] = useState<OnNowItem[] | null>(null);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [undo]);

  const setTap = (entity: string, id: number, tap: Tap | null) => {
    if (latest.current[entity] !== id) return;
    setTaps((prev) => {
      const next = { ...prev };
      if (tap) next[entity] = tap;
      else delete next[entity];
      return next;
    });
  };

  /** Follow one tap until the house shows it done, or it fails, or the device takes too long. */
  const follow = async (cmd: Command, id: number, first: SmartHomeResult) => {
    const started = Date.now();
    let res = first;
    for (;;) {
      if (latest.current[cmd.entity] !== id) return;
      if (!res.ok) {
        setError(res.reason);
        setTap(cmd.entity, id, { cmd, phase: "failed", reason: res.reason });
        return;
      }
      setView(res.view);
      setError(null);
      if (isApplied(res.view, cmd)) {
        setTap(cmd.entity, id, { cmd, phase: "done" });
        await sleep(DONE_MS);
        setTap(cmd.entity, id, null);
        return;
      }
      if (Date.now() - started >= CONFIRM_MS) {
        // The row now shows the house as it really is, with "לא הגיב".
        setTap(cmd.entity, id, { cmd, phase: "failed", reason: "timeout" });
        return;
      }
      setTap(cmd.entity, id, { cmd, phase: "waiting" });
      await sleep(CONFIRM_POLL_MS);
      res = await readHouse();
    }
  };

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
    ++generation.current;
    const id = ++seq.current;
    latest.current[cmd.entity] = id;
    setTaps((prev) => ({ ...prev, [cmd.entity]: { cmd, phase: "sending" } }));
    smartHomeAction(cmd).then(
      (res) => follow(cmd, id, res),
      (err: unknown) => {
        // Not the house: the app was updated while the page was open.
        if (!reloadIfNewVersion(err)) void follow(cmd, id, { ok: false, reason: "down" });
      },
    );
  };

  useEffect(() => {
    const poll = () => {
      if (document.visibilityState !== "visible") return;
      const gen = generation.current;
      void readHouse().then((res) => take(res, gen));
    };
    const timer = setInterval(poll, POLL_MS);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, []);

  const keep = new Set(Object.keys(taps));
  const onNow = onNowItems(view);
  const listed = onNowItems(view, keep);
  const room = view.rooms.find((r) => r.key === open);
  const autoOn = view.automations.filter((a) => a.on);

  const turnAllOff = () => {
    if (onNow.length === 0) return;
    for (const cmd of turnAllOffCommands(onNow)) send(cmd);
    setUndo(onNow);
  };
  const turnBack = () => {
    if (!undo) return;
    for (const cmd of turnBackOnCommands(undo)) send(cmd);
    setUndo(null);
  };

  const errorLine = error && (
    <p className="error" role="alert" data-testid="ha-error">
      <strong>{FAILURE_TEXT[error].title}</strong> {FAILURE_TEXT[error].hint}
    </p>
  );
  const toast = undo && (
    <div className="toast" role="status" data-testid="off-toast">
      <span>{turnedOffText(undo.length)}</span>
      <button type="button" className="toast-btn" onClick={turnBack}>
        ביטול
      </button>
      <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setUndo(null)}>
        ✕
      </button>
    </div>
  );

  if (room) {
    return (
      <div className="ha">
        {errorLine}
        <button type="button" className="text-button ha-back" onClick={() => setOpen(null)}>
          → כל הבית
        </button>
        <section className="ha-room" aria-labelledby={`ha-room-${room.key}`}>
          <h2 className="section-title" id={`ha-room-${room.key}`}>
            {room.name}
          </h2>
          <ul className="ha-list">
            {room.lights.map((l) => (
              <LightRow key={l.id} light={l} room={room.name} send={send} tap={taps[l.id]} />
            ))}
            {room.acs.map((a) => (
              <AcRow key={a.id} ac={a} room={room.name} send={send} tap={taps[a.id]} />
            ))}
          </ul>
        </section>
        {toast}
      </div>
    );
  }

  return (
    <div className="ha">
      {errorLine}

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
                aria-busy={s.running || taps[s.id]?.phase === "sending"}
                data-phase={taps[s.id]?.phase}
                onClick={() => send({ kind: "script.run", entity: s.id })}
              >
                <strong>{s.name}</strong>
                {taps[s.id] ? (
                  <small role="status">{tapText(taps[s.id])}</small>
                ) : (
                  s.running && <small>רץ עכשיו</small>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {autoOn.length > 0 && (
        <ul className="ha-list ha-auto" aria-label="אוטומציות פעילות">
          {autoOn.map((a) => (
            <li key={a.id} className="ha-row ha-auto-row" data-testid="automation-on">
              <span className="ha-info">
                <small>אוטומטי: {a.name}</small>
                {taps[a.id] && <TapLine tap={taps[a.id]} fallback="" send={send} />}
              </span>
              <Switch
                on={a.on}
                label={a.name}
                disabled={!a.available}
                onChange={(on) => send({ kind: on ? "automation.on" : "automation.off", entity: a.id })}
              />
            </li>
          ))}
        </ul>
      )}

      <section aria-labelledby="ha-now">
        <div className="ha-now-head">
          <h2 className="section-title" id="ha-now">
            פועל עכשיו
          </h2>
          {onNow.length > 0 && (
            <button type="button" className="text-button" onClick={turnAllOff}>
              לכבות הכול
            </button>
          )}
        </div>
        {listed.length === 0 ? (
          <p className="ha-status" data-testid="all-off">
            הכול כבוי
          </p>
        ) : (
          <ul className="ha-list" data-testid="on-now">
            {listed.map((i) => (
              <li key={i.id} className="ha-row" data-testid="on-now-row">
                <span className="ha-info">
                  <strong>{i.name}</strong>
                  <TapLine tap={taps[i.id]} fallback={`${i.room} · ${i.detail}`} send={send} />
                </span>
                <Switch
                  on={onNow.some((n) => n.id === i.id)}
                  label={`${i.room}: ${i.name}`}
                  onChange={(on) => send({ kind: `${i.kind}.${on ? "on" : "off"}`, entity: i.id })}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {view.rooms.length > 0 && (
        <section aria-labelledby="ha-rooms">
          <h2 className="section-title" id="ha-rooms">
            לפי חדר
          </h2>
          <ul className="ha-list">
            {view.rooms.map((r) => (
              <li key={r.key}>
                <button type="button" className="ha-room-link" onClick={() => setOpen(r.key)}>
                  <span>
                    <strong>{r.name}</strong> · {roomSummary(r)}
                  </span>
                  <span aria-hidden="true">←</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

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

      {view.automations.length > 0 && (
        <details className="ha-all-auto">
          <summary>כל האוטומציות</summary>
          <ul className="ha-list">
            {view.automations.map((a) => (
              <li key={a.id} className="ha-row" data-testid="automation">
                <span className="ha-info">
                  <strong>{a.name}</strong>
                  <TapLine tap={taps[a.id]} fallback={`רץ לאחרונה: ${a.last}`} send={send} />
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
                {!a.on && (
                  <Switch
                    on={a.on}
                    label={a.name}
                    disabled={!a.available}
                    onChange={(on) => send({ kind: on ? "automation.on" : "automation.off", entity: a.id })}
                  />
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {toast}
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

function LightRow({ light, room, send, tap }: { light: LightView; room: string; send: Send; tap?: Tap }) {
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

function AcRow({ ac, room, send, tap }: { ac: AcView; room: string; send: Send; tap?: Tap }) {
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
