import { useState, type FormEvent } from "react";

/**
 * Field errors from the last server answer, minus the fields edited since.
 * A message on a corrected field points at the wrong thing (WCAG 3.3.1), so it goes on first edit.
 * Put `onChange` on the `<form>` (change events bubble); call `clear(name)` for fields that
 * are set in code. `edited(name)` tells if a field was touched since the answer.
 */
export function useFieldErrors<E extends Record<string, string | undefined>>(answer: unknown, errors: E | undefined) {
  const [cleared, setCleared] = useState<{ answer: unknown; keys: string[] }>({ answer, keys: [] });
  // A new server answer brings new errors: start again.
  const keys = cleared.answer === answer ? cleared.keys : [];
  const clear = (name: string) => {
    if (!name || keys.includes(name)) return;
    setCleared({ answer, keys: [...keys, name] });
  };
  const e: Partial<E> = {};
  for (const k of Object.keys(errors ?? {}) as (keyof E & string)[]) if (!keys.includes(k)) e[k] = errors![k];
  return {
    e,
    clear,
    edited: (name: string) => keys.includes(name),
    onChange: (ev: FormEvent<HTMLFormElement>) => clear((ev.target as HTMLInputElement).name),
  };
}
