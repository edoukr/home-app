import type { ReceiptModel } from "@/lib/receipts";
import type { FetchFn } from "@/lib/gmail-oauth";

type Env = Record<string, string | undefined>;

export const DEFAULT_PROJECT = "home-management-516617";
// gemini-2.5-flash was retired on Vertex (404 from 12/2026). Check the model still answers before changing.
export const DEFAULT_MODEL = "gemini-3.5-flash";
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

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

/** One Gemini call that answers in JSON. Never logs what was sent. */
function jsonCaller(env: Env, fetchFn: FetchFn, onCall?: () => Promise<void>) {
  let token: Promise<string | undefined> | undefined;
  return async (prompt: string, parts: Part[]): Promise<unknown> => {
    await onCall?.();
    token ??= accessToken(env, fetchFn);
    const bearer = await token;
    const res = await fetchFn(geminiUrl(env), {
      method: "POST",
      headers: { "content-type": "application/json", ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt }] },
        contents: [{ role: "user", parts }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
    });
    if (!res.ok) throw new Error(`gemini ${res.status}`);
    const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    return JSON.parse(body.candidates?.[0]?.content?.parts?.[0]?.text ?? "");
  };
}

/** Gemini on Vertex AI as the receipt model. Returns the parsed JSON the model wrote. Never logs the email text. */
export function geminiModel(env: Env = process.env, fetchFn: FetchFn = fetch, onCall?: () => Promise<void>): ReceiptModel {
  const call = jsonCaller(env, fetchFn, onCall);
  return (prompt, text) => call(prompt, [{ text }]);
}

/** Gemini with a recording (base64) instead of text. */
export type MediaModel = (prompt: string, mimeType: string, base64: string) => Promise<unknown>;

export function geminiMediaModel(env: Env = process.env, fetchFn: FetchFn = fetch, onCall?: () => Promise<void>): MediaModel {
  const call = jsonCaller(env, fetchFn, onCall);
  return (prompt, mimeType, data) => call(prompt, [{ inlineData: { mimeType, data } }, { text: "Do it." }]);
}
