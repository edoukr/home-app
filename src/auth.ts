import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { isAllowedEmail } from "@/lib/allowlist";
import { getDb } from "@/lib/db";
import { e2eLoginEnabled } from "@/lib/e2e-login";
import { recordSignIn } from "@/lib/users";

const providers: Provider[] = [Google];

// Playwright only. See src/lib/e2e-login.ts for the guard.
if (e2eLoginEnabled()) {
  providers.push(
    Credentials({
      id: "e2e",
      credentials: { email: {} },
      authorize: ({ email }) => {
        const e = String(email ?? "");
        return isAllowedEmail(e, process.env.ALLOWED_EMAILS) ? { email: e, name: e.startsWith("partner") ? "Partner Two" : "Test User" } : null;
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    signIn: async ({ user, profile }) => {
      const email = profile?.email ?? user?.email;
      if (!email || !isAllowedEmail(email, process.env.ALLOWED_EMAILS)) return false;
      try {
        await recordSignIn(getDb(), email, profile?.name ?? user?.name);
      } catch (err) {
        // A name is nice to have. Never block a sign-in on it.
        console.error("recordSignIn failed", err);
      }
      return true;
    },
  },
});
