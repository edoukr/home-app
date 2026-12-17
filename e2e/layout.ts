import type { Page } from "@playwright/test";
import { findLayoutProblems, type LayoutSnapshot } from "../src/lib/layout-check";

/** Collect boxes from the page. All the rules live in src/lib/layout-check.ts. */
async function collect(page: Page): Promise<LayoutSnapshot> {
  return page.evaluate(() => {
    const CONTROL = "button, a[href], input, select, textarea, [role=button]";
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;

    const hidden = (el: Element): boolean => {
      for (let n: Element | null = el; n; n = n.parentElement) {
        if (n.getAttribute("aria-hidden") === "true" || n.hasAttribute("hidden")) return true;
        const cs = getComputedStyle(n);
        if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return true;
        // Content of a closed <details> is not shown (only its <summary>).
        if (n instanceof HTMLDetailsElement && !n.open && !el.closest("summary")) return true;
      }
      return false;
    };
    // Fixed and sticky elements (the add button, toasts) float over the content on purpose.
    const floating = (el: Element): boolean => {
      for (let n: Element | null = el; n; n = n.parentElement) {
        const p = getComputedStyle(n).position;
        if (p === "fixed" || p === "sticky") return true;
      }
      return false;
    };
    const selectorOf = (el: Element): string => {
      const cls = [...el.classList].slice(0, 2).map((c) => "." + c).join("");
      return el.tagName.toLowerCase() + cls;
    };
    const inViewport = (r: { x: number; y: number; width: number; height: number }) =>
      r.width > 0 && r.height > 0 && r.x < vw && r.x + r.width > 0 && r.y < vh && r.y + r.height > 0;

    type Entry = { el: Element; kind: "text" | "control"; rect: DOMRect; text: string };
    const entries: Entry[] = [];

    for (const el of document.body.querySelectorAll("*")) {
      if (hidden(el) || floating(el)) continue;
      if (el.matches(CONTROL)) {
        const rect = el.getBoundingClientRect();
        const text = (el.textContent ?? "").trim() || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "";
        if (inViewport(rect) && rect.width > 2 && rect.height > 2) entries.push({ el, kind: "control", rect, text });
        continue;
      }
      // Text: only the element's own text nodes, so a wide block does not count as covering its row.
      const nodes = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      if (nodes.length === 0) continue;
      const range = document.createRange();
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const n of nodes) {
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) {
          if (r.width === 0 || r.height === 0) continue;
          left = Math.min(left, r.left);
          top = Math.min(top, r.top);
          right = Math.max(right, r.right);
          bottom = Math.max(bottom, r.bottom);
        }
      }
      if (left === Infinity) continue;
      const rect = new DOMRect(left, top, right - left, bottom - top);
      if (inViewport(rect)) {
        entries.push({ el, kind: "text", rect, text: nodes.map((n) => n.textContent!.trim()).join(" ") });
      }
    }

    const ids = new Map<Element, number>();
    entries.forEach((e, i) => ids.set(e.el, i));
    const boxes = entries.map((e, i) => {
      const ancestors: number[] = [];
      // Elements in the page that contain this one (also covers text inside a link or label).
      for (let n = e.el.parentElement; n; n = n.parentElement) {
        const id = ids.get(n);
        if (id !== undefined) ancestors.push(id);
      }
      // Controls that wrap text sit in the other direction: a label wraps its input.
      return {
        id: i,
        ancestors,
        kind: e.kind,
        selector: selectorOf(e.el),
        text: e.text,
        x: e.rect.x,
        y: e.rect.y,
        width: e.rect.width,
        height: e.rect.height,
      };
    });

    const clipped: LayoutSnapshot["clipped"] = [];
    for (const el of document.body.querySelectorAll("*")) {
      const cs = getComputedStyle(el);
      if (cs.overflowX !== "hidden" && cs.overflowX !== "clip") continue;
      // Long text in a field scrolls inside it: that is how inputs work.
      if (el.matches("input, textarea, select")) continue;
      if (hidden(el) || el.scrollWidth <= el.clientWidth) continue;
      clipped.push({
        selector: selectorOf(el),
        text: (el.textContent ?? "").trim(),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        ellipsis: cs.textOverflow === "ellipsis",
      });
    }

    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      boxes,
      clipped,
    };
  });
}

/** Fail with a clear message when the page in view has overlap, sideways scroll or clipped text. */
export async function checkLayout(page: Page): Promise<void> {
  const problems = findLayoutProblems(await collect(page));
  if (problems.length > 0) {
    throw new Error(`Layout problems on ${new URL(page.url()).pathname}:\n- ${problems.join("\n- ")}`);
  }
  await checkLines(page);
}

/**
 * Rows built with `<Line>` ("name · price", src/app/user-text.tsx): on one visual line, the parts
 * must come in logical order, right to left. A name ending in English or digits must not swap
 * with the price ("נורות ₪30 · LED").
 */
export async function checkLines(page: Page): Promise<void> {
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    for (const line of document.querySelectorAll("[data-line]")) {
      const parts = [...line.querySelectorAll("bdi")].map((b) => ({ text: b.textContent ?? "", r: b.getBoundingClientRect() }));
      for (let i = 1; i < parts.length; i++) {
        const a = parts[i - 1].r;
        const b = parts[i].r;
        if (a.width === 0 || b.width === 0 || Math.abs(a.top - b.top) > a.height) continue; // hidden, or wrapped
        if (b.right > a.left + 1) out.push(`"${parts[i - 1].text}" and "${parts[i].text}" are in the wrong order`);
      }
    }
    return out;
  });
  if (bad.length > 0) throw new Error(`Bidi problems on ${new URL(page.url()).pathname}:\n- ${bad.join("\n- ")}`);
}
