import type { ReceiptModel } from "@/lib/receipts";
import type { FetchFn } from "@/lib/gmail-oauth";

type Env = Record<string, string | undefined>;

export const DEFAULT_PROJECT = "home-management-516617";
export const DEFAULT_MODEL = "gemini-2.5-flash";
export const METADATA_TOKEN_URL = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

export function geminiUrl(env: Env): string {
  const location = env.VERTEX_LOCATION?.trim() || "global";
  const base = env.GEMINI_API_BASE?.trim() || (location === "global" ? "https://aiplatform.googleapis.com" : `https://${location}-aiplatform.googleapis.com`);
  const project = env.GOOGLE_CLOUD_PROJECT?.trim() || DEFAULT_PROJECT;
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  return `${base}/v1/projects/${project}/locations/${location}/publishers/google/models/${model}:generateContent`;
}

/** Cloud Run service account token. Skipped when a test base URL is set. */
async function accessToken(env: Env, fetchFn: FetchFn): Promise<string | undefined> {
  if (env.GEMINI_API_BASE?.trim()) return undefined;
  const res = await fetchFn(METADATA_TOKEN_URL, { headers: { "metadata-flavor": "Google" } });
  if (!res.ok) throw new Error("no token");
  return ((await res.json()) as { access_token: string }).access_token;
}

/** Gemini on Vertex AI as the receipt model. Returns the parsed JSON the model wrote. Never logs the email text. */
export function geminiModel(env: Env = process.env, fetchFn: FetchFn = fetch, onCall?: () => Promise<void>): ReceiptModel {
  let token: Promise<string | undefined> | undefined;
  return async (prompt, text) => {
    await onCall?.();
    token ??= accessToken(env, fetchFn);
    const bearer = await token;
    const res = await fetchFn(geminiUrl(env), {
      method: "POST",
      headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt }] },
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
    });
    if (!res.ok) throw new Error(`gemini ${res.status}`);
    const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return JSON.parse(body.candidates?.[0]?.content?.parts?.[0]?.text ?? "");
  };
}
