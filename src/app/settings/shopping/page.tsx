import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import { SettingsForm } from "../settings-form";

export default async function ShoppingSettingsPage() {
  await connection();
  const settings = await loadSettings(getDb());
  return (
    <main>
      <BackLink href="/settings" />
      <header className="room-header" data-paint="sky">
        <h1>רשימת קניות</h1>
        <p>מתי פריט עולה לרשימה, ומאיזה זמן לומדים</p>
      </header>
      <SettingsForm soonDays={settings.soonDays} windowDays={settings.windowDays} />
    </main>
  );
}
