import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { PUSH_LABELS, PUSH_TYPES, loadPrefs } from "@/lib/push";
import { NotificationSettings } from "./notification-settings";

export default async function NotificationsPage() {
  await connection();
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const prefs = await loadPrefs(getDb(), email);
  const admin = isAdmin(email, process.env.ADMIN_EMAILS);
  return (
    <main>
      <BackLink href={admin ? "/settings" : "/"} />
      <header className="room-header" data-paint="sky">
        <h1>התראות</h1>
        <p>הודעות לטלפון, רק כשיש משהו שחשוב לדעת</p>
      </header>
      <NotificationSettings
        publicKey={process.env.VAPID_PUBLIC_KEY?.trim() ?? ""}
        prefs={prefs}
        types={PUSH_TYPES.map((type) => ({ type, ...PUSH_LABELS[type] }))}
      />
    </main>
  );
}
