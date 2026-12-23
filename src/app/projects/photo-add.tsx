"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { fitWithin, JPEG_QUALITY, MAX_PHOTO_SIDE, THUMB_SIDE } from "@/lib/project-photos";

/** Shrinks the picked photo on the phone to a JPEG whose long side is at most `max`. */
async function resize(file: File, max: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("זה לא קובץ תמונה");
  });
  const { width, height } = fitWithin(bitmap.width, bitmap.height, max);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", JPEG_QUALITY));
  if (!blob) throw new Error("no jpeg");
  return blob;
}

/** One button per stage. The phone offers camera or gallery. */
export function PhotoAdd({ projectId, stage, resetKey = "" }: { projectId: string; stage: string; /** Changes when something else on the page changed; hides a stale error. */ resetKey?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errorState, setError] = useState({ text: "", resetKey });
  const error = errorState.resetKey === resetKey ? errorState.text : "";

  async function onPick(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (files.length === 0) return;
    setBusy(true);
    setError({ text: "", resetKey });
    try {
      for (const file of files) {
        const form = new FormData();
        form.set("stage", stage);
        form.set("file", await resize(file, MAX_PHOTO_SIDE), "photo.jpg");
        form.set("thumb", await resize(file, THUMB_SIDE), "thumb.jpg");
        const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/photos`, { method: "POST", body: form });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error ?? "ההעלאה נכשלה, נסו שוב");
        }
      }
      router.refresh();
    } catch (e) {
      setError({ text: e instanceof Error && /[א-ת]/.test(e.message) ? e.message : "ההעלאה נכשלה, נסו שוב", resetKey });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="photo-add">
      <label className="button photo-add-button" aria-disabled={busy}>
        {busy ? "מעלים…" : "הוספת תמונה"}
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={busy}
          aria-label={`הוספת תמונה: ${stage}`}
          onChange={(e) => void onPick(e.currentTarget)}
        />
      </label>
      {error && <small className="field-error" role="alert">{error}</small>}
    </div>
  );
}
