import { requireAdmin } from "@/app/settings/require-admin";
import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import { SettingsForm } from "../settings-form";

export const metadata = { title: "רשימת קניות" };

export default async function ShoppingSettingsPage() {
  await connection();
  await requireAdmin();
  const settings = await loadSettings(getDb());
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>רשימת קניות</h1>
      </header>
      <SettingsForm soonDays={settings.soonDays} windowDays={settings.windowDays} />
    </main>
  );
}
