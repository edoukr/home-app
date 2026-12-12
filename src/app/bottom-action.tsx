import Link from "next/link";

/** A room's one main action: full width, fixed at the bottom above the bottom nav. */
export function BottomAction({ href, children }: { href: string; children: string }) {
  return (
    <div className="bottom-action">
      <Link href={href} className="button" data-testid="bottom-action">{children}</Link>
    </div>
  );
}
