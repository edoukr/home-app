"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { CATEGORIES } from "@/lib/expenses";
import { savedText, type Capture } from "@/lib/capture";
import { saveCaptureAction } from "./actions";

type Phase = "idle" | "recording" | "thinking" | "review" | "saved";

const MAX_SECONDS = 60;
/** Chrome records webm, Safari on iPhone records mp4. Take the first one this phone can do. */
const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

/** The mic on the home screen: say it, check what we understood, one tap to save. */
export function VoiceCapture({ open = false }: { open?: boolean }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [capture, setCapture] = useState<Capture>({ items: [], expenses: [] });
  const [done, setDone] = useState("");
  const [saving, startSaving] = useTransition();
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function start() {
    setError("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("הטלפון הזה לא מאפשר הקלטה מהאתר");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("אין הרשאה למיקרופון. אפשר לאשר אותה בהגדרות הדפדפן");
      return;
    }
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (timer.current) clearTimeout(timer.current);
      void send(new Blob(chunks, { type: rec.mimeType || type || "audio/mp4" }));
    };
    recorder.current = rec;
    rec.start();
    timer.current = setTimeout(stop, MAX_SECONDS * 1000);
    setPhase("recording");
  }

  function stop() {
    if (recorder.current?.state === "recording") recorder.current.stop();
    setPhase("thinking");
  }

  async function send(blob: Blob) {
    try {
      const res = await fetch("/api/capture", { method: "POST", headers: { "content-type": blob.type }, body: blob });
      const body = (await res.json()) as Capture & { error?: string };
      if (!res.ok || body.error) {
        setError(body.error ?? "משהו השתבש. אפשר לנסות שוב");
        setPhase("idle");
        return;
      }
      setCapture({ items: body.items, expenses: body.expenses });
      setPhase("review");
    } catch {
      setError("אין חיבור. אפשר לנסות שוב");
      setPhase("idle");
    }
  }

  function save() {
    startSaving(async () => {
      const result = await saveCaptureAction(capture);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(savedText(result));
      setPhase("saved");
    });
  }

  const reset = () => {
    setPhase("idle");
    setError("");
  };
  const setItem = (i: number, v: string) => setCapture((c) => ({ ...c, items: c.items.map((x, j) => (j === i ? v : x)) }));
  const dropItem = (i: number) => setCapture((c) => ({ ...c, items: c.items.filter((_, j) => j !== i) }));
  const setExpense = (i: number, patch: Partial<Capture["expenses"][number]>) =>
    setCapture((c) => ({ ...c, expenses: c.expenses.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const dropExpense = (i: number) => setCapture((c) => ({ ...c, expenses: c.expenses.filter((_, j) => j !== i) }));
  const empty = capture.items.length === 0 && capture.expenses.length === 0;

  return (
    <section className="voice" aria-label="הקלטה" data-testid="voice">
      {(phase === "idle" || phase === "recording" || phase === "thinking") && (
        <button
          type="button"
          className={`button voice-button${phase === "recording" ? " voice-recording" : ""}`}
          onClick={phase === "recording" ? stop : start}
          disabled={phase === "thinking"}
          data-testid="voice-button"
        >
          {phase === "idle" && "🎤 להגיד במקום להקליד"}
          {phase === "recording" && "⏹ סיימתי"}
          {phase === "thinking" && "מבין…"}
        </button>
      )}
      {phase === "idle" && open && !error && <p className="home-last">לחצו ותגידו מה נגמר או מה שילמתם</p>}
      {error && (
        <p className="field-error" role="alert" data-testid="voice-error">
          {error}
        </p>
      )}
      {phase === "review" && (
        <div className="flash" data-testid="voice-review">
          <strong>זה מה שהבנתי:</strong>
          {capture.items.length > 0 && <span className="inv-sub">לרשימת הקניות</span>}
          {capture.items.map((item, i) => (
            <div className="field-row" key={`i${i}`}>
              <label className="field">
                <input aria-label="פריט" value={item}onChange={(e) => setItem(i, e.target.value)} maxLength={80} data-testid="voice-item" />
              </label>
              <button type="button" className="text-button" aria-label={`להסיר ${item}`} onClick={() => dropItem(i)}>✕</button>
            </div>
          ))}
          {capture.expenses.length > 0 && <span className="inv-sub">הוצאות</span>}
          {capture.expenses.map((e, i) => (
            <div className="voice-expense" key={`e${i}`}>
              <div className="field-row">
                <label className="field">
                  <input aria-label="סכום ב-₪" value={e.amount}inputMode="decimal" onChange={(ev) => setExpense(i, { amount: ev.target.value })} data-testid="voice-amount" />
                </label>
                <label className="field">
                  <select aria-label="קטגוריה" value={e.category} onChange={(ev) => setExpense(i, { category: ev.target.value })}>
                    {CATEGORIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <button type="button" className="text-button" aria-label={`להסיר הוצאה ${e.note || e.amount}`} onClick={() => dropExpense(i)}>✕</button>
              </div>
              <label className="field">
                <input aria-label="פירוט" value={e.note}onChange={(ev) => setExpense(i, { note: ev.target.value })} maxLength={200} />
              </label>
            </div>
          ))}
          {error && <span className="field-error">{error}</span>}
          <button type="button" className="button" onClick={save} disabled={saving || empty} data-testid="voice-save">
            שמירה
          </button>
          <button type="button" className="text-button" onClick={reset}>ביטול</button>
        </div>
      )}
      {phase === "saved" && (
        <div className="flash" data-testid="voice-saved">
          <strong>{done}</strong>
          <span>
            <Link href="/inventory/shopping" className="text-button">לרשימת הקניות ←</Link>
            {" · "}
            <Link href="/expenses" className="text-button">להוצאות ←</Link>
          </span>
          <button type="button" className="text-button" onClick={reset}>עוד אחד</button>
        </div>
      )}
    </section>
  );
}
