"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncNowAction } from "./actions";

export function SyncButton() {
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <button
        type="button"
        className="button button-quiet"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setMessage(await syncNowAction());
            router.refresh();
          })
        }
      >
        {pending ? "מעדכן…" : "עדכן עכשיו"}
      </button>
      {message && <p className="copy-status" role="status">{message}</p>}
    </>
  );
}
