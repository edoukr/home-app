"use client";

import { useEffect, useState, useTransition } from "react";
import type { PushPrefs, PushType } from "@/lib/push";
import { setPrefAction, subscribeAction, testAction, unsubscribeAction } from "./actions";

type Props = {
  publicKey: string;
  prefs: PushPrefs;
  types: { type: PushType; title: string; hint: string }[];
};

type Device = "checking" | "unsupported" | "blocked" | "off" | "on";

/** The VAPID key as the bytes the browser wants. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=");
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export function NotificationSettings({ publicKey, prefs, types }: Props) {
  const [device, setDevice] = useState<Device>("checking");
  const [values, setValues] = useState(prefs);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    void (async () => {
      if (!supported()) return setDevice("unsupported");
      if (Notification.permission === "denied") return setDevice("blocked");
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      setDevice((await reg?.pushManager.getSubscription()) ? "on" : "off");
    })();
  }, []);

  async function turnOn() {
    setNote("");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return setDevice(permission === "denied" ? "blocked" : "off");
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
    const result = await subscribeAction(sub.toJSON());
    if (!result.ok) return setNote(result.error);
    setDevice("on");
    setNote("ההתראות פועלות במכשיר הזה");
  }

  async function turnOff() {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await unsubscribeAction(sub.endpoint);
      await sub.unsubscribe();
    }
    setDevice("off");
    setNote("");
  }

  async function sendTest() {
    const count = await testAction();
    setNote(count > 0 ? "שלחנו הודעת ניסיון" : "לא הצלחנו לשלוח. כדאי לכבות ולהפעיל שוב");
  }

  function flip(type: PushType, on: boolean) {
    setValues((v) => ({ ...v, [type]: on }));
    setSaved(false);
    startTransition(async () => {
      await setPrefAction(type, on);
      setSaved(true);
    });
  }

  return (
    <>
      <section aria-labelledby="device-title" data-testid="push-device" data-state={device}>
        <h2 id="device-title" className="section-title">המכשיר הזה</h2>
        {!publicKey && <p data-testid="push-off">ההתראות עוד לא הופעלו בשרת.</p>}
        {publicKey && device === "unsupported" && (
          <p data-testid="push-unsupported">
            הדפדפן הזה לא תומך בהתראות. באייפון מוסיפים קודם את האפליקציה למסך הבית (שיתוף ← הוספה למסך הבית) ופותחים משם.
          </p>
        )}
        {publicKey && device === "blocked" && <p>ההתראות חסומות בהגדרות של המכשיר. מאשרים אותן שם ומנסים שוב.</p>}
        {publicKey && device === "off" && (
          <button type="button" className="button" onClick={() => void turnOn()}>הפעל התראות במכשיר הזה</button>
        )}
        {publicKey && device === "on" && (
          <div className="home-actions">
            <button type="button" className="button button-quiet" onClick={() => void sendTest()}>שלח הודעת ניסיון</button>
            <button type="button" className="button button-quiet" onClick={() => void turnOff()}>כבה במכשיר הזה</button>
          </div>
        )}
        {note && <p className="copy-status" role="status">{note}</p>}
      </section>

      <section aria-labelledby="types-title">
        <h2 id="types-title" className="section-title">על מה להתריע</h2>
        <ul className="manage-list" data-testid="push-types" aria-busy={busy}>
          {types.map((t) => (
            <li key={t.type}>
              <label className="manage-row">
                <span className="manage-main">
                  <strong>{t.title}</strong>
                  <span>{t.hint}</span>
                </span>
                <input type="checkbox" role="switch" className="switch-input" name={t.type} checked={values[t.type]} onChange={(e) => flip(t.type, e.target.checked)} />
              </label>
            </li>
          ))}
        </ul>
        <p className="copy-status" role="status" data-testid="push-saved">{saved && !busy ? "נשמר" : ""}</p>
        <p><small>לא שולחים הודעות בין 22:00 ל-08:00. כל דבר מדווחים פעם אחת, ולכל סוג עד הודעה אחת ביום.</small></p>
      </section>
    </>
  );
}
