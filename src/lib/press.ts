/** The longest a submit button shows "sending" when nothing on the page tells us the answer came. */
export const MAX_SENDING_MS = 8000;

/**
 * Mark a submitted form's button `data-sending` (a soft pulse in globals.css) until the answer
 * shows: any change inside the form (new values, an error, a "שומר…" label), a form reset, or
 * `maxMs`. A button that leaves the page takes the mark with it.
 */
export function markSending(form: HTMLFormElement, button: HTMLElement, maxMs = MAX_SENDING_MS): void {
  button.setAttribute("data-sending", "");
  const done = () => {
    button.removeAttribute("data-sending");
    observer.disconnect();
    form.removeEventListener("reset", done);
    clearTimeout(timer);
  };
  const observer = new MutationObserver(done);
  observer.observe(form, { childList: true, subtree: true, characterData: true });
  form.addEventListener("reset", done);
  const timer = setTimeout(done, maxMs);
}

/** The document-wide submit listener: marks the button of any form sent with one. */
export function onSubmitMark(e: Event): void {
  const form = e.target;
  const button = (e as SubmitEvent).submitter;
  if (!(form instanceof HTMLFormElement) || !(button instanceof HTMLElement)) return;
  markSending(form, button);
}
