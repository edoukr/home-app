"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { failureText, type ActionFailure } from "@/lib/action-failure";

/** One line under "שמירה" when the save never reached the server. The form keeps what was typed. */
export function SaveFailure({ kind }: { kind: ActionFailure }) {
  const path = usePathname();
  const search = useSearchParams().toString();
  const back = encodeURIComponent(search ? `${path}?${search}` : path);
  return (
    <p className="field-error" role="alert" data-testid="save-failure">
      {failureText(kind)}
      {kind === "signedOut" && (
        <>
          {" "}
          <a className="text-button" href={`/login?next=${back}`}>
            להתחבר ←
          </a>
        </>
      )}
    </p>
  );
}
