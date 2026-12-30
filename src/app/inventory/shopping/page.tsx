import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { emptyListText, listItems } from "@/lib/inventory";
import { loadSyncedSections } from "@/lib/meals";
import { loadRecentChips, loadSuggestionNames, shoppingText } from "@/lib/shopping";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { CopyButton } from "../copy-button";
import { ShoppingList } from "./shopping-list";

export const metadata = { title: "מטבח · קניות" };

export default async function ShoppingPage() {
  await connection();
  const db = getDb();
  const items = await listItems(db);
  const sections = await loadSyncedSections(db, new Date(), { items });
  const [recent, suggestions] = await Promise.all([loadRecentChips(db, sections), loadSuggestionNames(db, sections, items)]);
  const pantryCount = items.length;
  const text = shoppingText(sections);
  return (
    <main>
      <RoomBand room="kitchen" paint="sage" title="מטבח" />
      <RoomTabs room="kitchen" current="shopping" />
      <ShoppingList sections={sections} empty={emptyListText(pantryCount)} recent={recent} suggestions={suggestions} />
      {text && <CopyButton text={text} />}
    </main>
  );
}
