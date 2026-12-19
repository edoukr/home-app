"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { formatDate } from "@/lib/dates";
import { photoReceiptHref } from "@/lib/receipt-history";
import { fitSize, photoSavedText, type PhotoReview } from "@/lib/receipt-photo";
import { saveReceiptPhotoAction } from "./receipt-actions";

type Phase = "idle" | "thinking" | "review" | "saved";

/** Draw the photo smaller (and as JPEG) before it is sent: a phone photo is many MB. Falls back to the file as is. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitSize(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    return blob ?? file;
  } catch {
    return file;
  }
}

/** "צילום קבלה" on the home screen: snap it, check what we read, one tap to save. */
export function ReceiptPhoto() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [review, setReview] = useState<PhotoReview>({ store: "", date: "", total: "", items: [] });
  const [done, setDone] = useState("");
  const [receiptId, setReceiptId] = useState("");
  const photo = useRef<Blob | null>(null);
  const [saving, startSaving] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  async function send(file: File) {
    setError("");
    setPhase("thinking");
    try {
      const blob = await shrink(file);
      photo.current = blob;
      const res = await fetch("/api/receipt-photo", { method: "POST", headers: { "content-type": blob.type || "image/jpeg" }, body: blob });
      const body = (await res.json()) as PhotoReview & { error?: string };
      if (!res.ok || body.error) {
        setError(body.error ?? "משהו השתבש. אפשר לנסות שוב");
        setPhase("idle");
        return;
      }
      setReview(body);
      setPhase("review");
    } catch {
      setError("אין חיבור. אפשר לנסות שוב");
      setPhase("idle");
    }
  }

  function save() {
    startSaving(async () => {
      const result = await saveReceiptPhotoAction(review);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(photoSavedText(result));
      setReceiptId(result.receiptId);
      setPhase("saved");
      // The receipts page shows the photo. Best effort: the receipt is saved without it.
      const blob = photo.current;
      photo.current = null;
      if (blob) {
        void fetch(`/api/receipts/${encodeURIComponent(result.receiptId)}/photo`, { method: "PUT", headers: { "content-type": blob.type || "image/jpeg" }, body: blob }).catch(() => {});
      }
    });
  }

  const reset = () => {
    setPhase("idle");
    setError("");
  };
  const setItem = (i: number, name: string) => setReview((r) => ({ ...r, items: r.items.map((x, j) => (j === i ? { ...x, name } : x)) }));
  const dropItem = (i: number) => setReview((r) => ({ ...r, items: r.items.filter((_, j) => j !== i) }));

  return (
    <>
    <section className="voice" aria-label="צילום קבלה" data-testid="receipt-photo">
      {(phase === "idle" || phase === "thinking") && (
        <>
          <input
            ref={input}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            data-testid="receipt-file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void send(file);
            }}
          />
          <button type="button" className="button voice-button" onClick={() => input.current?.click()} disabled={phase === "thinking"} data-testid="receipt-button">
            {phase === "thinking" ? "קורא את הקבלה…" : "צילום קבלה"}
          </button>
        </>
      )}
      {phase === "review" && (
        <div className="flash" data-testid="receipt-review">
          <strong>זה מה שקראתי:</strong>
          <span className="inv-sub">
            {review.store || "קבלה"} · {formatDate(review.date)}
          </span>
          <label className="field">
            <span>סכום ב-₪</span>
            <input value={review.total} inputMode="decimal" onChange={(e) => setReview((r) => ({ ...r, total: e.target.value }))} data-testid="receipt-total" />
          </label>
          {review.items.length > 0 && <span className="inv-sub">מה נקנה (מה שיש במלאי יסומן כ״יש״)</span>}
          {review.items.map((item, i) => (
            <div className="field-row" key={i}>
              <label className="field">
                <input aria-label="פריט" value={item.name} onChange={(e) => setItem(i, e.target.value)} maxLength={100} data-testid="receipt-item" />
              </label>
              <button type="button" className="text-button" aria-label={`להסיר ${item.name}`} onClick={() => dropItem(i)}>✕</button>
            </div>
          ))}
          <button type="button" className="button" onClick={save} disabled={saving} data-testid="receipt-save">
            שמירה
          </button>
          <button type="button" className="text-button" onClick={reset}>ביטול</button>
        </div>
      )}
      {phase === "saved" && (
        <div className="flash" data-testid="receipt-saved">
          <strong>{done}</strong>
          <span>
            <Link href="/expenses" className="text-button">להוצאות ←</Link>
            {" · "}
            <Link href="/inventory" className="text-button">למלאי ←</Link>
            {" · "}
            <Link href={photoReceiptHref(receiptId)} className="text-button" data-testid="receipt-details">מה הקבלה עדכנה ←</Link>
          </span>
          <button type="button" className="text-button" onClick={reset}>עוד קבלה</button>
        </div>
      )}
    </section>
      {error && (
        <div className="home-quick-note" data-testid="receipt-note">
          <p className="field-error" role="alert" data-testid="receipt-error">
            {error}
          </p>
          <Link href="/expenses/new?from=/" className="text-button" data-testid="receipt-type-instead">
            להקליד במקום ←
          </Link>
        </div>
      )}
    </>
  );
}
