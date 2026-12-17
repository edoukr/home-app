import type { ReactNode } from "react";

/** Text a person typed (a name, a note). Its direction follows its own first letter, so English or digits at the end never pull the text next to it into the wrong order. */
export function UserText({ children }: { children: ReactNode }) {
  return <bdi>{children}</bdi>;
}

/** "part · part": every part in its own bidi isolate. Empty parts are skipped. Money parts come from `formatShekel` (src/lib). */
export function Line({ parts }: { parts: readonly string[] }) {
  const shown = parts.filter((p) => p !== "");
  return (
    <span data-line="">
      {shown.map((p, i) => (
        <span key={i}>
          {i > 0 && " · "}
          <UserText>{p}</UserText>
        </span>
      ))}
    </span>
  );
}
