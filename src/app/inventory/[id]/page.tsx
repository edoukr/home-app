import { BackLink } from "@/app/back-link";
import { notFound } from "next/navigation";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import { CATEGORIES, COUNTED_UNITS, getItem, PLACES, priceInputText } from "@/lib/inventory";
import { loadItemRate, rateText } from "@/lib/inventory-usage";
import { categoryDefaults, explicitStore, listStores } from "@/lib/stores";
import { UNITS } from "@/lib/units";
import { DeleteButton } from "../delete-button";
import { ItemForm } from "../item-form";

export const metadata = { title: "עריכת פריט" };

export default async function EditItemPage(props: PageProps<"/inventory/[id]">) {
  const from = safeFrom((await props.searchParams).from);
  await connection();
  const db = getDb();
  const item = await getItem(db, (await props.params).id);
  if (!item) notFound();
  const stores = await listStores(db);
  const set = explicitStore(item, stores);
  const rate = await loadItemRate(db, item.id, new Date(), (await loadSettings(db)).windowDays);
  return (
    <main>
      <BackLink href="/inventory" from={from} />
      <header className="room-header" data-paint="sage">
        <h1>עריכת פריט</h1>
      </header>
      <ItemForm
        from={from}
        id={item.id}
        places={PLACES}
        categories={CATEGORIES}
        units={UNITS}
        countedUnits={COUNTED_UNITS}
        initial={{
          name: item.name,
          place: item.place,
          category: item.category,
          amount: String(item.amount),
          unit: item.unit,
          want: String(item.want),
          min: String(item.min),
          counted: item.counted ? "yes" : "no",
          storeId: set?.id ?? "",
          price: priceInputText(item.price),
          note: item.note,
        }}
        stores={stores}
        defaults={categoryDefaults(stores)}
        oldStore={set ? "" : item.store}
      />
      <p className="inv-rate" data-testid="rate">{rateText(rate, item.unit)}</p>
      <div className="danger-zone">
        <DeleteButton id={item.id} from={from} />
      </div>
    </main>
  );
}
