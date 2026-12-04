import Link from "next/link";
import { CATEGORIES, DEFAULT_WANT, PLACES } from "@/lib/inventory";
import { DEFAULT_UNIT, UNITS } from "@/lib/units";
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
        categories={CATEGORIES}
        units={UNITS}
        initial={{ name: "", place: "", category: "", amount: "1", unit: DEFAULT_UNIT, want: String(DEFAULT_WANT), store: "", price: "" }}
      />
    </main>
  );
}
