import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { adminAccess } from "@/lib/admin";

/**
 * Server gate for everything under /settings except a person's own Gmail page.
 * Not signed in -> login. Not an admin -> home. Returns the admin's email.
 */
export async function requireAdmin(): Promise<string> {
  const email = (await auth())?.user?.email;
  const access = adminAccess(email, process.env.ADMIN_EMAILS);
  if (access === "login") redirect("/login");
  if (access === "home") redirect("/");
  return email as string;
}
