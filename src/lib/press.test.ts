// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HAPTIC_MS, markSending, MAX_SENDING_MS, onPressHaptic, onSubmitMark } from "./press";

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

describe("onPressHaptic", () => {
  function press(html: string, pointerType = "touch") {
    document.body.innerHTML = html;
    const target = document.querySelector("[data-t]")!;
    const e = new Event("pointerdown");
    Object.defineProperty(e, "target", { value: target });
    Object.defineProperty(e, "pointerType", { value: pointerType });
    return e;
  }

  it("ticks on a touched button, and on a child of one", () => {
    const vibrate = vi.fn(() => true);
    onPressHaptic(press(`<button data-t>שמירה</button>`), { vibrate });
    onPressHaptic(press(`<a class="button"><span data-t>הוספה</span></a>`), { vibrate });
    expect(vibrate).toHaveBeenCalledTimes(2);
    expect(vibrate).toHaveBeenCalledWith(HAPTIC_MS);
  });

  it("stays quiet on a mouse, plain text, a disabled button, or a phone without vibrate", () => {
    const vibrate = vi.fn(() => true);
    onPressHaptic(press(`<button data-t>שמירה</button>`, "mouse"), { vibrate });
    onPressHaptic(press(`<p data-t>טקסט</p>`), { vibrate });
    onPressHaptic(press(`<button disabled data-t>שמירה</button>`), { vibrate });
    expect(vibrate).not.toHaveBeenCalled();
    expect(() => onPressHaptic(press(`<button data-t>שמירה</button>`), {} as Navigator)).not.toThrow();
    expect(() => onPressHaptic(press(`<button data-t>שמירה</button>`), undefined)).not.toThrow();
  });

  it("ignores a target that is not an element, and a vibrate that throws", () => {
    const e = new Event("pointerdown");
    Object.defineProperty(e, "pointerType", { value: "touch" });
    Object.defineProperty(e, "target", { value: document });
    const vibrate = vi.fn(() => true);
    onPressHaptic(e, { vibrate });
    expect(vibrate).not.toHaveBeenCalled();
    const throwing = vi.fn(() => {
      throw new Error("blocked");
    });
    expect(() => onPressHaptic(press(`<button data-t>שמירה</button>`), { vibrate: throwing })).not.toThrow();
  });
});
