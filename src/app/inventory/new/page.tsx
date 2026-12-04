import Link from "next/link";
import { DEFAULT_WANT, PLACES } from "@/lib/inventory";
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
        initial={{ name: "", place: "", amount: "1", want: String(DEFAULT_WANT), store: "", price: "" }}
      />
    </main>
  );
}
