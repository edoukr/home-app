import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSettings } from "@/lib/settings";
import { CATEGORIES, COUNTED_UNITS, getItem, PLACES, priceInputText } from "@/lib/inventory";
import { loadRates, rateText } from "@/lib/inventory-usage";
import { UNITS } from "@/lib/units";
import { DeleteButton } from "../delete-button";
import { ItemForm } from "../item-form";

export default async function EditItemPage(props: PageProps<"/inventory/[id]">) {
  await connection();
  const db = getDb();
  const item = await getItem(db, (await props.params).id);
  if (!item) notFound();
  const rates = await loadRates(db, new Date(), (await loadSettings(db)).windowDays);
  return (
    <main>
      <Link href="/inventory" className="back">→ מלאי</Link>
      <header className="room-header" data-paint="sage">
        <h1>עריכת פריט</h1>
      </header>
      <ItemForm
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
          counted: item.counted ? "yes" : "no",
          store: item.store,
          price: priceInputText(item.price),
        }}
      />
      <p className="inv-rate" data-testid="rate">{rateText(rates[item.id], item.unit)}</p>
      <div className="danger-zone">
        <DeleteButton id={item.id} />
      </div>
    </main>
  );
}
