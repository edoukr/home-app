// One place that starts a GitHub Actions workflow (workflow_dispatch) with GITHUB_DISPATCH_TOKEN.
// Used by the Telegram webhook and by the cron tick.

type Env = Record<string, string | undefined>;
type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export const REPO = "edoukr/home-app";

/** An unset or placeholder ("unset") secret is empty. */
export const secretValue = (v: string | undefined) => {
  const s = (v ?? "").trim();
  return s && s !== "unset" ? s : "";
};

export type DispatchResult = "ok" | "no-token" | "failed";

/** Start `workflow` on main. Never throws. */
export async function dispatchWorkflow(
  workflow: string,
  inputs: Record<string, string> | undefined,
  env: Env = process.env,
  fetchFn: FetchFn = fetch,
): Promise<DispatchResult> {
  const token = secretValue(env.GITHUB_DISPATCH_TOKEN);
  if (!token) return "no-token";
  const base = env.GITHUB_API_BASE || "https://api.github.com";
  try {
    const res = await fetchFn(`${base}/repos/${REPO}/actions/workflows/${workflow}/dispatches`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "home-app",
      },
      body: JSON.stringify(inputs ? { ref: "main", inputs } : { ref: "main" }),
    });
    return res.ok ? "ok" : "failed";
  } catch {
    return "failed";
  }
}
