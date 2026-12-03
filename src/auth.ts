import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { isAllowedEmail } from "@/lib/allowlist";
import { e2eLoginEnabled } from "@/lib/e2e-login";

const providers: Provider[] = [Google];

// Playwright only. See src/lib/e2e-login.ts for the guard.
if (e2eLoginEnabled()) {
  providers.push(
    Credentials({
      id: "e2e",
      credentials: { email: {} },
      authorize: ({ email }) => {
        const e = String(email ?? "");
        return isAllowedEmail(e, process.env.ALLOWED_EMAILS) ? { email: e, name: "Test User" } : null;
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    signIn: ({ user, profile }) => isAllowedEmail(profile?.email ?? user?.email, process.env.ALLOWED_EMAILS),
  },
});
