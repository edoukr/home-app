/** The toast text when a tap could not reach the server (no signal): says which tap was lost. */
export function saveFailedText(name: string): string {
  return `לא נשמר: ${name} · אין חיבור`;
}

/** Runs a server action; a thrown error (network down) becomes `{ ok: false }` instead of reaching the error screen. */
export async function attempt<T>(run: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    return { ok: true, value: await run() };
  } catch {
    return { ok: false };
  }
}
