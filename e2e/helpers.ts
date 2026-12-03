import type { Page } from "@playwright/test";

export const TEST_EMAIL = "e2e@example.com";

/** Sign in through the test-only "e2e" provider (see src/lib/e2e-login.ts). */
export async function signIn(page: Page, email = TEST_EMAIL) {
  const { csrfToken } = await (await page.request.get("/api/auth/csrf")).json();
  const res = await page.request.post("/api/auth/callback/e2e", {
    form: { email, csrfToken, callbackUrl: "/" },
    maxRedirects: 0,
  });
  if (res.status() >= 400) throw new Error(`e2e sign-in failed: ${res.status()}`);
}
