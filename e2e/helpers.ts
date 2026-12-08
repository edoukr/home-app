import type { Page } from "@playwright/test";
import { checkLayout } from "./layout";

/*
 * RULE: a spec owns its data.
 * All specs share one server and one in-memory store, and they run in any order (and retry).
 * So: create your data with a unique name (`uid()`), and assert only on your own rows
 * ("mine is there", "mine went away"). Never assert exact counts or totals of shared or
 * seeded data, and put anything you change back (or reset it first) when others may touch it.
 */

/** A short unique tag for names a spec creates. Digits only, so it never reads as text. */
export function uid(): string {
  return `${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

export const TEST_EMAIL = "e2e@example.com";

/** Sign in through the test-only "e2e" provider (see src/lib/e2e-login.ts). */
export async function signIn(page: Page, email = TEST_EMAIL) {
  // Switching users: leave the page and let its last requests finish (link prefetch and the
  // usage beacon sent on pagehide). Their responses refresh the old user's session cookie.
  await page.goto("about:blank");
  await page.waitForTimeout(300);
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.context().clearCookies();
    const { csrfToken } = await (await page.request.get("/api/auth/csrf")).json();
    const res = await page.request.post("/api/auth/callback/e2e", {
      form: { email, csrfToken, callbackUrl: "/" },
      maxRedirects: 0,
    });
    if (res.status() >= 400) throw new Error(`e2e sign-in failed: ${res.status()}`);
    const session = await (await page.request.get("/api/auth/session")).json();
    // A refused email (not on the allowlist) ends with no session: that is the expected result.
    if (session?.user?.email === email || !session?.user) return;
    await page.waitForTimeout(300);
  }
  throw new Error(`e2e sign-in did not switch to ${email}`);
}

/** Choose a category on the item form: opens the "קטגוריה: X" row first. */
export async function pickCategory(page: Page, name: string) {
  const group = page.getByRole("group", { name: "קטגוריה" });
  const radio = group.getByRole("radio", { name });
  if (!(await radio.isVisible())) await group.getByText(/^קטגוריה:/).click();
  await radio.check();
}

/**
 * Save a phone screenshot for the owner's "it's live" Telegram message.
 * Name it in the PR body: `Screens: <name>`. Files go to `screens/` (not committed).
 */
/** Opens a folded "+ …" add form (a no-op when it is already open). */
export async function openAdd(page: Page, label: string) {
  const details = page.locator("details.add-more", { has: page.locator("summary", { hasText: label }) });
  if ((await details.getAttribute("open")) === null) await details.locator("summary").click();
}

/**
 * Open a page and wait until React has hydrated it. A click before hydration does nothing
 * (tab buttons and links are client components), which made CI flaky on slow runners.
 */
export async function waitHydrated(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector("main") ?? document.body;
    return Object.keys(el).some((k) => k.startsWith("__reactProps$") || k.startsWith("__reactFiber$"));
  });
}

/** Make every `page.goto` in this test wait for hydration. Call it from `test.beforeEach`. */
export function hydrateOnGoto(page: Page) {
  const goto = page.goto.bind(page);
  page.goto = (async (url: string, options?: Parameters<Page["goto"]>[1]) => {
    const res = await goto(url, options);
    if (url !== "about:blank") await waitHydrated(page);
    return res;
  }) as Page["goto"];
}

export async function shot(page: Page, name: string) {
  if (!/^[a-z0-9-]{1,40}$/.test(name)) throw new Error(`bad screen name: ${name}`);
  await checkLayout(page);
  await page.screenshot({ path: `screens/${name}.png`, fullPage: false });
}
