import { cookies } from "next/headers";
import { encodeFlash, FLASH_COOKIE, type Flash } from "@/lib/expense-flash";

/** The toast for the next screen. The month screen clears it when it shows it. */
export async function setFlash(flash: Flash | undefined): Promise<void> {
  if (!flash) return;
  (await cookies()).set(FLASH_COOKIE, encodeFlash(flash), { path: "/expenses", maxAge: 60, sameSite: "lax" });
}
