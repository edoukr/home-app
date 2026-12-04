import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { CATEGORIES } from "@/lib/inventory";
import { categoryDefaults, DEFAULT_KIND, KINDS, listStores } from "@/lib/stores";
import { StoreForm } from "../store-form";

export default async function NewStorePage() {
  await connection();
  const stores = await listStores(getDb());
  return (
    <main>
      <Link href="/settings/stores" className="back">→ מקומות קנייה</Link>
      <header className="room-header" data-paint="sky">
        <h1>מקום קנייה חדש</h1>
      </header>
      <StoreForm
        kinds={KINDS}
        categories={CATEGORIES}
        owners={categoryDefaults(stores)}
        initial={{ name: "", kind: DEFAULT_KIND, website: "", note: "", categories: [], isProjectDefault: false, senders: "" }}
      />
    </main>
  );
}
