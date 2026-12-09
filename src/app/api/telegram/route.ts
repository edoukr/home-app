import { handleTelegramWebhook, SECRET_HEADER } from "@/lib/telegram-webhook";

// Public in the proxy: Telegram calls this, and the secret header is checked in the handler.
export async function POST(request: Request) {
  const raw: unknown = await request.json().catch(() => null);
  const status = await handleTelegramWebhook(raw, request.headers.get(SECRET_HEADER));
  return new Response(null, { status });
}
