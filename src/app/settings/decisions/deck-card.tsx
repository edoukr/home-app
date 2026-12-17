"use client";

import { useActionState } from "react";
import { GAINS_LABEL, GAINS_TEXT, LETTERS, TEXT_MAX, isFinal, pickText, type DeckSection, type Pick } from "@/lib/deck";
import { decideAction, type DecideState } from "./actions";

/** One proposal: why, who gains, pictures, sources, the options to tap, and an answer in words. */
export function DeckCard({ deck, section: s, pick, onPick }: { deck: string; section: DeckSection; pick?: Pick; onPick?: () => void }) {
  const [state, action, pending] = useActionState<DecideState, FormData>(decideAction, {});
  const final = isFinal(pick);
  const titleId = `deck-${s.issue}`;
  return (
    <article className="deck-card" aria-labelledby={titleId} data-testid={`deck-${s.issue}`} data-final={final}>
      <h2 id={titleId} className="deck-title">{s.title}</h2>
      <p className="deck-meta">
        {GAINS_LABEL[s.gains]}: <strong>{GAINS_TEXT[s.gains]}</strong>
      </p>
      {s.rule && <p className="deck-rule">משנה את כלל {s.rule} בכללי המוצר</p>}

      <h3 className="deck-label">למה</h3>
      <p className="deck-text">{s.why}</p>

      {(s.today || s.mock) && (
        <div className="deck-shots">
          {s.today && (
            <figure>
              <a href={s.today} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- pictures live on the deck branch */}
                <img src={s.today} alt="המסך היום" loading="lazy" />
              </a>
              <figcaption>היום</figcaption>
            </figure>
          )}
          {s.mock && (
            <figure>
              <a href={s.mock} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- pictures live on the deck branch */}
                <img src={s.mock} alt="הדמיה של המסך אחרי השינוי" loading="lazy" />
              </a>
              <figcaption>אחרי (הדמיה)</figcaption>
            </figure>
          )}
        </div>
      )}

      {s.basedOn.length > 0 && (
        <>
          <h3 className="deck-label">על מה זה מבוסס</h3>
          <ul className="deck-sources">
            {s.basedOn.map((b, i) => (
              <li key={i}>
                {b.url ? (
                  <a href={b.url} target="_blank" rel="noopener noreferrer">{b.text}</a>
                ) : (
                  b.text
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {s.howToTell && (
        <>
          <h3 className="deck-label">איך נדע שזה עבד</h3>
          <p className="deck-text">{s.howToTell}</p>
        </>
      )}

      <h3 className="deck-label">אפשרויות</h3>
      <form action={action} className="deck-form" onSubmit={onPick}>
        <input type="hidden" name="deck" value={deck} />
        <input type="hidden" name="issue" value={s.issue} />
        <div className="deck-options" role="group" aria-label="אפשרויות">
          {s.options.map((o) => (
            <button
              key={o.key}
              type="submit"
              name="choice"
              value={`option:${o.key}`}
              className="deck-option"
              aria-pressed={pick?.pick === "option" && pick.option === o.key}
              disabled={pending}
            >
              <b className="deck-letter">{LETTERS[o.key]}</b>
              <span>{o.text}</span>
              {o.recommended && <small className="deck-rec">מומלץ</small>}
            </button>
          ))}
        </div>
        <details className="deck-words" open={pick?.pick === "text" || undefined}>
          <summary className="text-button">לענות במילים</summary>
          <textarea
            name="text"
            aria-label="תשובה במילים"
            rows={3}
            maxLength={TEXT_MAX}
            defaultValue={pick?.pick === "text" ? pick.text : undefined}
            disabled={pending}
          />
          <button type="submit" name="choice" value="text" className="button" disabled={pending}>
            לשלוח תשובה
          </button>
        </details>
        <div className="deck-other">
          <button type="submit" name="choice" value="no" className="button button-quiet" disabled={pending} aria-pressed={pick?.pick === "no"}>
            לא לבנות
          </button>
          <button type="submit" name="choice" value="later" className="button button-quiet" disabled={pending} aria-pressed={pick?.pick === "later"}>
            אחר כך
          </button>
        </div>
        {state.error && <p className="field-error" role="alert">{state.error}</p>}
        <p className="copy-status deck-status" role="status">{pending ? "שולח…" : pickText(s, pick)}</p>
        {final && !pending && <p className="manage-hint deck-change">אפשר לשנות עד שהבנייה מתחילה</p>}
      </form>

      <a className="text-button deck-issue" href={s.url} target="_blank" rel="noopener noreferrer">הדיון ב-GitHub</a>
    </article>
  );
}
