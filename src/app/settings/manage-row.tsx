import Link from "next/link";
import type { Line } from "@/lib/manage";

/** One line: name (bold) and short state, with "←" at the inline-end when it opens something. */
export function ManageRow({ line, testId }: { line: Line; testId?: string }) {
  const body = (
    <>
      <strong>{line.title}</strong>
      {line.text && <span>{line.text}</span>}
      {line.href && <span className="manage-go" aria-hidden="true">←</span>}
    </>
  );
  return (
    <li data-failed={line.failed} data-testid={testId}>
      {line.href ? (
        <Link href={line.href} className="manage-row">{body}</Link>
      ) : (
        <div className="manage-row">{body}</div>
      )}
    </li>
  );
}
