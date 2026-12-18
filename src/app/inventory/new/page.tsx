import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { guessCategory } from "@/lib/inventory-category";
import { addedName, LAST_PLACE_COOKIE, suggestPlace } from "@/lib/inventory-add";
import { getDb } from "@/lib/db";
import { categoryDefaults, listStores } from "@/lib/stores";
import { CATEGORIES, DEFAULT_WANT, getItem, MAX_NAME_LENGTH, PLACES, priceInputText, UNCOUNTED_CATEGORIES, defaultCounted } from "@/lib/inventory";
import { DEFAULT_UNIT, UNITS } from "@/lib/units";
import { ItemForm } from "../item-form";

export default async function NewItemPage(props: PageProps<"/inventory/new">) {
  const query = await props.searchParams;
  const from = safeFrom(query.from);
  // "Save to pantry" on a one-off line brings its name along.
  const name = typeof query.name === "string" ? query.name.slice(0, MAX_NAME_LENGTH) : "";
  const added = addedName(query.added);
  // The one-off line it replaces: the item starts empty, so it is on the list.
  const oneOff = typeof query.oneOff === "string" ? query.oneOff.slice(0, 64) : "";
  await connection();
  const lastPlace = (await cookies()).get(LAST_PLACE_COOKIE)?.value ?? null;
  const category = guessCategory(name) ?? "";
  const stores = await listStores(getDb());
  // "העתקה לפריט חדש" in the row menu: start from that item, with an empty name.
  const copy = typeof query.copy === "string" ? await getItem(getDb(), query.copy.slice(0, 64)) : undefined;
  return (
    <main>
      <BackLink href="/inventory" from={from ?? "/inventory"} />
      <header className="room-header" data-paint="sage">
        <h1>פריט חדש</h1>
      </header>
      {added && <p className="field-hint" role="status" data-testid="added">נוסף: {added}</p>}
      <ItemForm
        key={`${added}-${typeof query.t === "string" ? query.t : ""}`}
        lastPlace={lastPlace}
        from={from}
        oneOff={oneOff}
        places={PLACES}
        categories={CATEGORIES}
        units={UNITS}
        uncountedCategories={UNCOUNTED_CATEGORIES}
        initial={
          copy
            ? { name, place: copy.place, category: copy.category, amount: String(copy.amount), unit: copy.unit, want: String(copy.want), min: String(copy.min), counted: copy.counted ? "yes" : "no", storeId: copy.storeId, price: priceInputText(copy.price), note: copy.note }
            : { name, place: suggestPlace(category, lastPlace), category, amount: oneOff ? "0" : "1", unit: DEFAULT_UNIT, want: String(DEFAULT_WANT), min: String(DEFAULT_WANT), counted: defaultCounted(category) ? "yes" : "no", storeId: "", price: "", note: "" }
        }
        stores={stores}
        defaults={categoryDefaults(stores)}
      />
    </main>
  );
}
