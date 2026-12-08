// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { markSending, MAX_SENDING_MS, onSubmitMark } from "./press";

function setup() {
  document.body.innerHTML = `<form><input name="x"><p class="msg"></p><button type="submit">שמירה</button></form>`;
  const form = document.querySelector("form")!;
  const button = document.querySelector("button")!;
  return { form, button };
}

/** MutationObserver callbacks run as microtasks. */
const flush = () => Promise.resolve();

describe("markSending", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("marks the button until something in the form changes", async () => {
    const { form, button } = setup();
    markSending(form, button);
    expect(button.hasAttribute("data-sending")).toBe(true);
    form.querySelector(".msg")!.textContent = "שגיאה";
    await flush();
    expect(button.hasAttribute("data-sending")).toBe(false);
  });

  it("ends on a form reset", () => {
    const { form, button } = setup();
    markSending(form, button);
    form.reset();
    expect(button.hasAttribute("data-sending")).toBe(false);
  });

  it("ends after the longest wait when nothing answers", () => {
    const { form, button } = setup();
    markSending(form, button);
    vi.advanceTimersByTime(MAX_SENDING_MS - 1);
    expect(button.hasAttribute("data-sending")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(button.hasAttribute("data-sending")).toBe(false);
  });
});

describe("onSubmitMark", () => {
  it("marks the submitter of a sent form", () => {
    const { form, button } = setup();
    onSubmitMark(new SubmitEvent("submit", { submitter: button }));
    expect(button.hasAttribute("data-sending")).toBe(false);
    form.addEventListener("submit", onSubmitMark);
    form.dispatchEvent(new SubmitEvent("submit", { submitter: button }));
    expect(button.hasAttribute("data-sending")).toBe(true);
  });

  it("does nothing without a submitter (Enter in a form with no button)", () => {
    const { form, button } = setup();
    form.addEventListener("submit", onSubmitMark);
    form.dispatchEvent(new SubmitEvent("submit"));
    expect(button.hasAttribute("data-sending")).toBe(false);
  });
});
