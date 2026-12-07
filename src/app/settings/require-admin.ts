import { redirect } from "next/navigation";
import { auth } from "@/auth";

/**
 * Server gate for everything under /settings. Both people have the same access:
 * the sign-in allowlist is the only gate. Not signed in -> login. Returns the email.
 * (The name is historical; there are no admins any more.)
 */
export async function requireAdmin(): Promise<string> {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  return email;
}
