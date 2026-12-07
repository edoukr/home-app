import { sendNotification } from "web-push";
import type { Sender } from "@/lib/notify";

/**
 * The real sender: Web Push with our VAPID keys. Undefined while the keys are not set,
 * so everything quietly does nothing (tests, and before the keys are added).
 * Not in src/lib: it only wraps the library, the logic around it is tested there.
 */
export function pushSender(env: Record<string, string | undefined> = process.env): Sender | undefined {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return undefined;
  const subject = env.VAPID_SUBJECT?.trim() || "mailto:admin@example.com";
  return async (sub, payload) => {
    try {
      await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
        vapidDetails: { subject, publicKey, privateKey },
        TTL: 6 * 60 * 60,
      });
      return "ok";
    } catch (err) {
      // 404/410: the phone unsubscribed. Never print the error object: it holds the endpoint.
      const status = (err as { statusCode?: number }).statusCode;
      return status === 404 || status === 410 ? "gone" : "error";
    }
  };
}
