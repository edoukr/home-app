type Env = Record<string, string | undefined>;

/**
 * Test-only sign-in for Playwright. On only when AUTH_E2E_LOGIN=1 AND the
 * process is not on Cloud Run (Cloud Run always sets K_SERVICE). Never set
 * AUTH_E2E_LOGIN in infra.
 */
export function e2eLoginEnabled(env: Env = process.env): boolean {
  return env.AUTH_E2E_LOGIN === "1" && !env.K_SERVICE;
}
