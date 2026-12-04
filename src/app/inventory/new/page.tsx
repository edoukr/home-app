import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { categoryDefaults, listStores } from "@/lib/stores";
import { CATEGORIES, COUNTED_UNITS, DEFAULT_WANT, PLACES } from "@/lib/inventory";
import { DEFAULT_UNIT, UNITS } from "@/lib/units";
import { ItemForm } from "../item-form";

export default async function NewItemPage(props: PageProps<"/inventory/new">) {
  const from = safeFrom((await props.searchParams).from);
  await connection();
  const stores = await listStores(getDb());
  return (
    <main>
      <BackLink href="/inventory" from={from} />
      <header className="room-header" data-paint="sage">
        <h1>פריט חדש</h1>
      </header>
      <ItemForm
        from={from}
        places={PLACES}
        categories={CATEGORIES}
        units={UNITS}
        countedUnits={COUNTED_UNITS}
        initial={{ name: "", place: "", category: "", amount: "1", unit: DEFAULT_UNIT, want: String(DEFAULT_WANT), counted: "yes", storeId: "", price: "", note: "" }}
        stores={stores}
        defaults={categoryDefaults(stores)}
      />
    </main>
  );
}
