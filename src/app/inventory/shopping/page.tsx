import { BackLink } from "@/app/back-link";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { loadSections, shoppingText } from "@/lib/shopping";
import { CopyButton } from "../copy-button";
import { ShoppingList } from "./shopping-list";

export default async function ShoppingPage(props: PageProps<"/inventory/shopping">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const sections = await loadSections(getDb());
  const text = shoppingText(sections);
  return (
    <main>
      <BackLink href="/inventory" from={from} />
      <header className="room-header" data-paint="sage">
        <h1>רשימת קניות</h1>
      </header>
      <ShoppingList sections={sections} />
      {text && <CopyButton text={text} />}
    </main>
  );
}
