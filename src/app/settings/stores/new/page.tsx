import { requireAdmin } from "@/app/settings/require-admin";
import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { CATEGORIES } from "@/lib/inventory";
import { categoryDefaults, DEFAULT_KIND, KINDS, listStores, projectDefaultStore } from "@/lib/stores";
import { StoreForm } from "../store-form";

export const metadata = { title: "מקום קנייה חדש" };

export default async function NewStorePage(props: PageProps<"/settings/stores/new">) {
  const from = safeFrom((await props.searchParams).from);
  await connection();
  await requireAdmin();
  const stores = await listStores(getDb());
  return (
    <main>
      <BackLink href="/settings/stores" from={from} />
      <header className="room-header" data-paint="sky">
        <h1>מקום קנייה חדש</h1>
      </header>
      <StoreForm
        from={from}
        kinds={KINDS}
        categories={CATEGORIES}
        owners={categoryDefaults(stores)}
        projectOwner={projectDefaultStore(stores)?.name}
        initial={{ name: "", kind: DEFAULT_KIND, website: "", note: "", categories: [], isProjectDefault: false, senders: "" }}
      />
    </main>
  );
}
