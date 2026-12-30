import { BackLink } from "@/app/back-link";
import { getDb } from "@/lib/db";
import { starterGroups, starterInPantry, STARTER_TITLE } from "@/lib/starter-pantry";
import { StarterPicker } from "./picker";

export const metadata = { title: "מלאי התחלתי" };

export default async function StarterPage() {
  const inPantry = await starterInPantry(getDb());
  return (
    <main>
      <BackLink href="/inventory" />
      <header className="room-header" data-paint="sage">
        <h1>{STARTER_TITLE}</h1>
      </header>
      <StarterPicker groups={starterGroups()} inPantry={inPantry} />
    </main>
  );
}
