"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  CONFIRM_MS,
  CONFIRM_POLL_MS,
  DONE_MS,
  FAILURE_TEXT,
  formatDegrees,
  isApplied,
  withTaps,
  type Command,
  type Failure,
  type RoomKey,
  type SmartHomeResult,
  type SmartHomeView,
  type Tap,
} from "@/lib/smart-home";
import type { BoilerView } from "@/lib/smart-home-boiler";
import { roomLineParts, roomPaint, roomTappable, roomToggleCommands, type PlanLayout } from "@/lib/smart-home-map";
import {
  checkedText,
  climateText,
  internetLineMeasures,
  measureText,
  MEASURE_NAMES,
  QUALITY_TEXT,
  sheetMeasures,
} from "@/lib/smart-home-readings";
import { SCENES, type SceneKey } from "@/lib/smart-home-scenes";
import { boilerLine, boilerPower, TIMER_MINUTES, TIMER_TOAST, TIMER_TOAST_MS, timerLabel } from "@/lib/smart-home-boiler";
import { withFrom } from "@/lib/nav";
import { sceneAction, smartHomeAction } from "./actions";
import { reloadIfNewVersion } from "../new-version";
import { AcRow, LightRow, Switch, TapLine, type Send } from "./rows";
import { Sheet } from "../sheet";
import { RoomBand } from "../room-band";

const POLL_MS = 10_000;
/** Holding a room on the map this long opens its sheet instead of switching its lights. */
const LONG_PRESS_MS = 500;
/** After a scene, read the house again once its Home Assistant script has had time to set the bulbs. */
const SCENE_REREAD_MS = 3000;

type Taps = Readonly<Record<string, Tap>>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function readHouse(): Promise<SmartHomeResult> {
  return fetch("/api/smart-home", { cache: "no-store" })
    .then((r) => r.json() as Promise<SmartHomeResult>)
    .catch(() => ({ ok: false, reason: "down" }) as const);
}

export function SmartHome({
  initial,
  layout,
  lastScene,
}: {
  initial: SmartHomeView;
  layout: PlanLayout | null;
  lastScene: SceneKey | null;
}) {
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
  const [open, setOpen] = useState<RoomKey | null>(null);
  const [more, setMore] = useState(false);
  const [net, setNet] = useState(false);
  const [boilerOpen, setBoilerOpen] = useState(false);
  // Bumped on every timer tap: each tap shows "כן, שמתי טיימר..." again for its full time.
  const [timerToast, setTimerToast] = useState(0);
  useEffect(() => {
    if (!timerToast) return;
    const t = setTimeout(() => setTimerToast(0), TIMER_TOAST_MS);
    return () => clearTimeout(t);
  }, [timerToast]);
  const [scene, setScene] = useState(lastScene);
  const [sceneBusy, setSceneBusy] = useState<SceneKey | null>(null);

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

  const runScene = (key: SceneKey) => {
    if (sceneBusy) return;
    const gen = ++generation.current;
    setSceneBusy(key);
    sceneAction(key).then(
      async (res) => {
        setSceneBusy(null);
        if (!res.ok) return setError(res.reason);
        setView(res.view);
        setError(null);
        setScene(key);
        await sleep(SCENE_REREAD_MS);
        take(await readHouse(), gen);
      },
      (err: unknown) => {
        setSceneBusy(null);
        if (!reloadIfNewVersion(err)) setError("down");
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

  const room = view.rooms.find((r) => r.key === open);
  const outside = view.temperatures.find((t) => t.id.endsWith("_outdoor_temperature"));
  const toggleRoom = (key: string) => {
    const r = view.rooms.find((x) => x.key === key);
    if (r) for (const cmd of roomToggleCommands(r)) send(cmd);
  };

  const errorLine = error && (
    <p className="error" role="alert" data-testid="ha-error">
      <strong>{FAILURE_TEXT[error].title}</strong> {FAILURE_TEXT[error].hint}
    </p>
  );

  return (
    <div className="ha">
      <RoomBand
        room="smart"
        paint="lilac"
        title="בית חכם"
        meta={outside && <span data-testid="outside-temp">בחוץ {outside.value}</span>}
        onMore={() => setMore(true)}
      />
      {errorLine}

      <div className="ha-scenes" role="group" aria-label="תרחישים">
        {SCENES.map((s) => (
          <button
            key={s.key}
            type="button"
            className="chip-btn"
            aria-pressed={scene === s.key}
            aria-busy={sceneBusy === s.key}
            disabled={sceneBusy !== null && sceneBusy !== s.key}
            onClick={() => runScene(s.key)}
          >
            {s.name}
          </button>
        ))}
      </div>

      {view.boiler && (
        <button
          type="button"
          className="ha-room-row ha-boiler-row"
          data-on={view.boiler.on}
          data-testid="boiler-row"
          onClick={() => setBoilerOpen(true)}
        >
          <span className="ha-room-text">
            <strong>{view.boiler.name}</strong>
            <small data-testid="boiler-line">{boilerLine(view.boiler, new Date())}</small>
          </span>
          {boilerPower(view.boiler) && (
            <span className="ha-room-value" dir="ltr">
              {measureText(boilerPower(view.boiler)!)}
            </span>
          )}
        </button>
      )}

      {layout && (
        <HouseMap
          layout={layout}
          view={view}
          onToggle={toggleRoom}
          onHold={(key) => setOpen(key as RoomKey)}
        />
      )}

      {view.rooms.length > 0 && (
        <ul className="ha-rooms" aria-label="חדרים">
          {view.rooms.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                className="ha-room-row"
                data-paint={roomPaint(r)}
                data-testid="room-row"
                onClick={() => setOpen(r.key)}
              >
                <span className="ha-room-text">
                  <strong>{r.name}</strong>
                  <small>
                    {roomLineParts(r, formatDegrees).map((part, i, all) => (
                      <span key={i} data-testid="line-part" style={{ whiteSpace: "nowrap" }}>
                        {part}
                        {i < all.length - 1 ? " · " : ""}
                      </span>
                    ))}
                  </small>
                </span>
                {climateText(r.measures) && (
                  <span className="ha-room-value" data-testid="room-climate" dir="ltr">
                    {climateText(r.measures)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {view.internet && (
        <button type="button" className="ha-room-row ha-net-row" data-testid="internet-row" onClick={() => setNet(true)}>
          <span className="ha-room-text">
            <strong>אינטרנט</strong>
            <small>
              {internetLineMeasures(view.internet).map((m, i, arr) => (
                <span key={m.kind} data-testid="line-part" style={{ whiteSpace: "nowrap" }}>
                  {MEASURE_NAMES[m.kind]} <bdi dir="ltr">{measureText(m)}</bdi>
                  {i < arr.length - 1 ? " · " : ""}
                </span>
              ))}
            </small>
          </span>
          {view.internet.quality && <span className="ha-room-value">{QUALITY_TEXT[view.internet.quality]}</span>}
        </button>
      )}

      {net && view.internet && (
        <Sheet title="אינטרנט" onClose={() => setNet(false)} testId="internet-sheet">
          <ul className="ha-list">
            {view.internet.quality && <MeasureRow name="איכות" value={QUALITY_TEXT[view.internet.quality]} />}
            {view.internet.measures.map((m) => (
              <MeasureRow key={m.kind} name={MEASURE_NAMES[m.kind]} value={measureText(m)} />
            ))}
            {view.internet.at && <MeasureRow name="נבדק" value={checkedText(view.internet.at, new Date())} />}
          </ul>
        </Sheet>
      )}

      {boilerOpen && view.boiler && (
        <BoilerSheet
          boiler={view.boiler}
          send={send}
          tap={taps[view.boiler.id]}
          onClose={() => setBoilerOpen(false)}
          onTimer={() => {
            setBoilerOpen(false);
            setTimerToast((n) => n + 1);
          }}
        />
      )}

      {timerToast > 0 && (
        <div className="toast" role="status" data-testid="timer-toast">
          <span>{TIMER_TOAST}</span>
          <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setTimerToast(0)}>
            ✕
          </button>
        </div>
      )}

      {room && (
        <Sheet
          title={room.name}
          onClose={() => setOpen(null)}
          testId="room-sheet"
          action={
            roomTappable(room) && (
              <Switch
                on={room.lights.some((l) => l.on)}
                label={`כל האורות: ${room.name}`}
                onChange={() => toggleRoom(room.key)}
              />
            )
          }
        >
          {sheetMeasures(room.measures).length > 0 && (
            <dl className="ha-readings" aria-label={`מדידות: ${room.name}`} data-testid="readings">
              {sheetMeasures(room.measures).map((m) => (
                <div key={m.kind} className="ha-reading" data-testid="reading">
                  <dt>{MEASURE_NAMES[m.kind]}</dt>
                  <dd dir="ltr">{measureText(m)}</dd>
                </div>
              ))}
            </dl>
          )}
          <ul className="ha-list">
            {room.lights.map((l) => (
              <LightRow key={l.id} light={l} room={room.name} send={send} tap={taps[l.id]} />
            ))}
            {room.acs.map((a) => (
              <AcRow key={a.id} ac={a} room={room.name} send={send} tap={taps[a.id]} />
            ))}
          </ul>
        </Sheet>
      )}

      {more && (
        <Sheet title="הגדרות הבית החכם" onClose={() => setMore(false)} testId="more-sheet">
          <section className="sheet-group" aria-labelledby="ha-more-auto">
            <h3 id="ha-more-auto">אוטומציות</h3>
            <ul className="ha-list">
              {view.automations.map((a) => (
                <li key={a.id} className="ha-row" data-testid="automation">
                  <span className="ha-info">
                    <strong>{a.name}</strong>
                    <TapLine tap={taps[a.id]} fallback={`רץ לאחרונה: ${a.last}`} send={send} />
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
          </section>
          <section className="sheet-group">
            <Link href={withFrom("/smart-home/graphs", "/smart-home")} className="ha-row ha-link">
              <span className="ha-info">
                <strong>גרפים</strong>
              </span>
              <span aria-hidden="true">←</span>
            </Link>
            <Link href={withFrom("/media", "/smart-home")} className="ha-row ha-link">
              <span className="ha-info">
                <strong>סרטים וסדרות</strong>
              </span>
              <span aria-hidden="true">←</span>
            </Link>
          </section>
          <section className="sheet-group" aria-labelledby="ha-more-conn">
            <h3 id="ha-more-conn">Home Assistant</h3>
            <p className="ha-conn" data-testid="ha-conn">
              {error ? `${FAILURE_TEXT[error].title}` : "מחובר"}
            </p>
          </section>
        </Sheet>
      )}
    </div>
  );
}

/**
 * The floor plan. A room is filled by its lights (light yellow bright, dark yellow dimmed, plain off).
 * A tap switches all its lights; holding opens its sheet. The room's temperature and humidity are small inside it.
 */
function HouseMap({
  layout,
  view,
  onToggle,
  onHold,
}: {
  layout: PlanLayout;
  view: SmartHomeView;
  onToggle: (key: string) => void;
  onHold: (key: string) => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const start = (key: string) => {
    held.current = false;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      held.current = true;
      onHold(key);
    }, LONG_PRESS_MS);
  };
  const stop = () => clearTimeout(timer.current);

  return (
    <svg
      className="ha-map"
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      role="group"
      aria-label="מפת הבית"
      data-testid="house-map"
      onContextMenu={(e) => e.preventDefault()}
    >
      {layout.rooms.map((r) => {
        const data = view.rooms.find((x) => x.key === r.id);
        const paint = data ? roomPaint(data) : "plain";
        const tappable = !!data && roomTappable(data);
        const climate = data ? climateText(data.measures) : "";
        return (
          <g
            key={r.id}
            className="ha-map-room"
            data-paint={paint}
            data-room={r.id}
            role="button"
            tabIndex={0}
            aria-label={`מפה: ${r.name}`}
            aria-pressed={paint === "bright" || paint === "dim"}
            onPointerDown={() => start(r.id)}
            onPointerUp={stop}
            onPointerLeave={stop}
            onPointerCancel={stop}
            onClick={() => {
              if (held.current) held.current = false;
              else if (tappable) onToggle(r.id);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (tappable) onToggle(r.id);
              } else if (e.key === "ContextMenu") {
                e.preventDefault();
                onHold(r.id);
              }
            }}
          >
            <polygon points={r.points} />
            <text x={r.label[0]} y={r.label[1]} className="ha-map-name">
              {r.name}
            </text>
            {climate && (
              <text x={r.label[0]} y={r.label[1] + 13} className="ha-map-temp">
                {climate}
              </text>
            )}
          </g>
        );
      })}
      {layout.walls.map((w, i) => (
        <line key={i} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} strokeWidth={w.width} className="ha-map-wall" />
      ))}
    </svg>
  );
}

/**
 * The water heater: what it draws, whether it is on and until when, and "להדליק ל-" 30, 45 or 60 minutes
 * (the Switcher's own timer turns it off, also with the app closed), or "לכבות".
 * A timer tap closes the sheet, and the page says "כן, שמתי טיימר...".
 */
function BoilerSheet({
  boiler,
  send,
  tap,
  onClose,
  onTimer,
}: {
  boiler: BoilerView;
  send: Send;
  tap?: Tap;
  onClose: () => void;
  onTimer: () => void;
}) {
  const power = boilerPower(boiler);
  return (
    <Sheet title={boiler.name} onClose={onClose} testId="boiler-sheet">
      {power && (
        <dl className="ha-readings" aria-label={`מדידות: ${boiler.name}`} data-testid="readings">
          <div className="ha-reading" data-testid="reading">
            <dt>{MEASURE_NAMES.power}</dt>
            <dd dir="ltr">{measureText(power)}</dd>
          </div>
        </dl>
      )}
      <ul className="ha-list">
        <li className="ha-row" data-testid="boiler-state">
          <span className="ha-info">
            <strong>{boiler.on ? "דולק" : "כבוי"}</strong>
            <TapLine tap={tap} fallback={boilerLine(boiler, new Date())} send={send} />
          </span>
        </li>
      </ul>
      <section className="sheet-group" aria-labelledby="boiler-timer">
        <h3 id="boiler-timer">{boiler.on ? "להדליק מחדש ל-" : "להדליק ל-"}</h3>
        <div className="ha-timers" role="group" aria-label="להדליק ל-">
          {TIMER_MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              className="chip-btn"
              disabled={!boiler.available}
              onClick={() => {
                send({ kind: "boiler.timer", entity: boiler.id, value: m });
                onTimer();
              }}
            >
              {timerLabel(m)}
            </button>
          ))}
        </div>
      </section>
      {boiler.on && (
        <button
          type="button"
          className="button button-quiet ha-boiler-off"
          disabled={!boiler.available}
          onClick={() => send({ kind: "boiler.off", entity: boiler.id })}
        >
          לכבות
        </button>
      )}
    </Sheet>
  );
}

/** One line of the internet sheet: its name, and the value at the end of the row. */
function MeasureRow({ name, value }: { name: string; value: string }) {
  return (
    <li className="ha-row ha-measure" data-testid="measure">
      <span className="ha-info">
        <strong>{name}</strong>
      </span>
      <span className="ha-measure-value" dir="ltr">
        {value}
      </span>
    </li>
  );
}
