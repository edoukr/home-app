"use client";

import { useEffect, useRef } from "react";

/** Put inside a form. When the form is submitted it adds `openMs`: how long the screen was open. Nothing else is read. */
export function OpenTimer() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const opened = Date.now();
    const onData = (e: FormDataEvent) => e.formData.set("openMs", String(Date.now() - opened));
    form.addEventListener("formdata", onData);
    return () => form.removeEventListener("formdata", onData);
  }, []);
  return <span ref={ref} hidden />;
}
