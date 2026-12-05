import Link from "next/link";
import type { Line } from "@/lib/manage";

/** One line: name (bold) and short state, with "←" in its own column at the inline-end when it opens something. */
export function ManageRow({ line, testId }: { line: Line; testId?: string }) {
  const body = (
    <>
      <span className="manage-main">
        <strong>{line.title}</strong>
        {line.text && <span>{line.text}</span>}
      </span>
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
