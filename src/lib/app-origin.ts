/**
 * Public origin of the app. Behind Cloud Run the server only sees its
 * internal address (0.0.0.0:8080), so production sets AUTH_URL.
 */
export function appOrigin(fallback: string, env: Record<string, string | undefined> = process.env): string {
  return env.AUTH_URL ? new URL(env.AUTH_URL).origin : fallback;
}
