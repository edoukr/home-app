"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { photoUrl, thumbUrl } from "@/lib/project-photos";

export type StripPhoto = { id: string; alt: string };

/**
 * Small thumbnails; a tap opens the full photo in a dialog on the same page (no new tab).
 * Arrows move between the photos of the stage; "✕" and the phone's back gesture close it.
 */
export function PhotoStrip({ photos, actions }: { photos: StripPhoto[]; actions: ReactNode[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open !== null && !el.open) el.showModal();
    if (open === null && el.open) el.close();
  }, [open]);

  // Back gesture: opening adds a history entry, going back closes the viewer.
  useEffect(() => {
    if (open === null) return;
    const onPop = () => setOpen(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open === null]); // eslint-disable-line react-hooks/exhaustive-deps

  function show(i: number) {
    if (open === null) window.history.pushState({ photo: true }, "");
    setOpen(i);
  }

  function close() {
    if (open === null) return;
    setOpen(null);
    if ((window.history.state as { photo?: boolean } | null)?.photo) window.history.back();
  }

  const current = open === null ? undefined : photos[open];
  return (
    <>
      <ul className="photo-strip">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" className="photo-open" onClick={() => show(i)} aria-label={`פתיחת תמונה: ${p.alt}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={thumbUrl(p.id)} alt={p.alt} loading="lazy" width={120} height={120} />
            </button>
            {actions[i]}
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        className="photo-viewer"
        aria-label="תמונה"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        {current && open !== null && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(current.id)} alt={current.alt} />
            <button type="button" className="photo-viewer-close" onClick={close} aria-label="סגירה">✕</button>
            {photos.length > 1 && (
              <div className="photo-viewer-nav">
                <button type="button" aria-label="התמונה הקודמת" disabled={open <= 0} onClick={() => setOpen(open - 1)}>
                  →
                </button>
                <span>{open + 1} מתוך {photos.length}</span>
                <button type="button" aria-label="התמונה הבאה" disabled={open >= photos.length - 1} onClick={() => setOpen(open + 1)}>
                  ←
                </button>
              </div>
            )}
          </>
        )}
      </dialog>
    </>
  );
}
