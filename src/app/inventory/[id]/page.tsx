import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { getItem, PLACES, priceInputText } from "@/lib/inventory";
import { DeleteButton } from "../delete-button";
import { ItemForm } from "../item-form";

export default async function EditItemPage(props: PageProps<"/inventory/[id]">) {
  await connection();
  const item = await getItem(getDb(), (await props.params).id);
  if (!item) notFound();
  return (
    <main>
      <Link href="/inventory" className="back">→ מלאי</Link>
      <header className="room-header" data-paint="sage">
        <h1>עריכת פריט</h1>
      </header>
      <ItemForm
        id={item.id}
        places={PLACES}
        initial={{
          name: item.name,
          place: item.place,
          amount: String(item.amount),
          lowAt: String(item.lowAt),
          store: item.store,
          price: priceInputText(item.price),
        }}
      />
      <div className="danger-zone">
        <DeleteButton id={item.id} />
      </div>
    </main>
  );
}
