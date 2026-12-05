import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { emptyListText, listItems } from "@/lib/inventory";
import { loadSyncedSections } from "@/lib/meals";
import { loadRecentChips, shoppingText } from "@/lib/shopping";
import { KitchenTabs } from "@/app/kitchen-tabs";
import { CopyButton } from "../copy-button";
import { ShoppingList } from "./shopping-list";

export default async function ShoppingPage(props: PageProps<"/inventory/shopping">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const db = getDb();
  const sections = await loadSyncedSections(db);
  const pantryCount = (await listItems(db)).length;
  const recent = await loadRecentChips(db, sections);
  const text = shoppingText(sections);
  return (
    <main>
      <BackLink href="/" from={from} />
      <header className="room-header" data-paint="sage">
        <h1>מטבח</h1>
      </header>
      <KitchenTabs current="shopping" />
      <ShoppingList sections={sections} empty={emptyListText(pantryCount)} recent={recent} />
      {text && <CopyButton text={text} />}
    </main>
  );
}
