# Proposal format (the daily decision deck reads this)

Every proposal (label `proposal`, plus `ux` / `design` / `dev`) ends with a deck part in
exactly this shape. `.github/scripts/decision-deck.mjs` parses it into one section of Edo's
daily decision deck (`/settings/decisions`). A proposal missing a part is filled in by the
deck agent or sent back (`needs-work`), and stays out of the deck until it is complete.

Field names stay English, as below. **What you write in them is Hebrew**: Edo reads it in
the deck. The rest of the issue (title, steps, notes) stays English.

```
## Deck
**Title:** short Hebrew name of the change
**Why:** the problem from the user's view, 1-3 short lines
**Who gains:** Edo | Dafna | both
**Based on:**
- [Name of app / standard / study](https://link) - what it does
- [...](https://...)
**Options:**
- A: what we would do, and what it costs the user (recommended)
- B: ...
- C: leave it as it is
**Picture:**
Route: /chores/all
Mock target: main
```html
<!-- the recommended option, as it would look on that page -->
```
**How to tell it worked:** what we would see if it helped
**Rule:** 2
```

Rules for the fields:
- **Based on**: at least one link. Look at how leading apps solve it first.
- **Options**: 2-3, one marked `(recommended)`. "Leave it as it is" is a fair option.
- **Picture**: `Route:` is a page without ids (the deck job screenshots it with test data).
  The ```html block replaces the content of `Mock target` (a CSS selector, default `main`)
  on that page, so the mock looks like the real app. Use the app's own class names
  (`src/app/globals.css`, the page's source), Hebrew text, realistic data, no scripts and
  no outside images or fonts. A change nobody sees: `**Picture:** none (no visible change)`.
- **Rule**: only for a "Change rule N" proposal (a rule in `PRODUCT.md`). Leave it out otherwise.
- Never propose against `PRODUCT.md`.
