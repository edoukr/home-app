import Link from "next/link";
import { DEFAULT_LOW_AT, PLACES } from "@/lib/inventory";
import { ItemForm } from "../item-form";

export default function NewItemPage() {
  return (
    <main>
      <Link href="/inventory" className="back">→ מלאי</Link>
      <header className="room-header" data-paint="sage">
        <h1>פריט חדש</h1>
      </header>
      <ItemForm
        places={PLACES}
        initial={{ name: "", place: "", amount: "1", lowAt: String(DEFAULT_LOW_AT), store: "", price: "" }}
      />
    </main>
  );
}
