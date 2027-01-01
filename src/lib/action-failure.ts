/** Why a form's server action call failed before it could answer. */
export type ActionFailure = "offline" | "signedOut";

/** A server-action POST: Next sends the action id in this header. */
export function isActionRequest(method: string, headers: Pick<Headers, "get">): boolean {
  return method === "POST" && headers.get("next-action") !== null;
}

/**
 * The proxy answers an action POST with no session with a 401 (not a redirect to /login), which
 * Next's client reports as "An unexpected response was received from the server". Anything else
 * that throws (fetch failed, no signal) is a connection problem.
 */
export function actionFailure(err: unknown): ActionFailure {
  const message = err instanceof Error ? err.message : String(err);
  return /unexpected response was received/i.test(message) ? "signedOut" : "offline";
}

/** The line under "שמירה" for a failure. */
export function failureText(kind: ActionFailure): string {
  return kind === "signedOut" ? "צריך להתחבר מחדש" : "לא נשמר · אין חיבור";
}

/**
 * Wraps a server action for useActionState so a network error or a non-action response comes back
 * as state (with what was typed) instead of throwing into the route error boundary.
 */
export function guardAction<S>(
  action: (prev: S, formData: FormData) => Promise<S>,
  onFail: (formData: FormData, failure: ActionFailure) => S,
): (prev: S, formData: FormData) => Promise<S> {
  return async (prev, formData) => {
    try {
      return await action(prev, formData);
    } catch (err) {
      // redirect() and notFound() from the action are control flow, not failures.
      const digest = err instanceof Error ? (err as { digest?: unknown }).digest : undefined;
      if (typeof digest === "string" && digest.startsWith("NEXT_")) throw err;
      return onFail(formData, actionFailure(err));
    }
  };
}
