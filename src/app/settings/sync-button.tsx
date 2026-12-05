"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { syncNowAction } from "./actions";

export function SyncButton() {
  const [message, setMessage] = useState({ text: "", href: "" });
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
      {message.text && (
        <p className="copy-status" role="status">
          {message.href ? <Link href={message.href}>{message.text} ←</Link> : message.text}
        </p>
      )}
    </>
  );
}
