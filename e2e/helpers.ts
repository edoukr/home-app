import type { Page } from "@playwright/test";
import { checkLayout } from "./layout";

export const TEST_EMAIL = "e2e@example.com";

/** Sign in through the test-only "e2e" provider (see src/lib/e2e-login.ts). */
export async function signIn(page: Page, email = TEST_EMAIL) {
  // A second sign-in does not replace an existing session, so start clean.
  await page.context().clearCookies();
  const { csrfToken } = await (await page.request.get("/api/auth/csrf")).json();
  const res = await page.request.post("/api/auth/callback/e2e", {
    form: { email, csrfToken, callbackUrl: "/" },
    maxRedirects: 0,
  });
  if (res.status() >= 400) throw new Error(`e2e sign-in failed: ${res.status()}`);
}

/**
 * Save a phone screenshot for the owner's "it's live" Telegram message.
 * Name it in the PR body: `Screens: <name>`. Files go to `screens/` (not committed).
 */
export async function shot(page: Page, name: string) {
  if (!/^[a-z0-9-]{1,40}$/.test(name)) throw new Error(`bad screen name: ${name}`);
  await checkLayout(page);
  await page.screenshot({ path: `screens/${name}.png`, fullPage: false });
}
