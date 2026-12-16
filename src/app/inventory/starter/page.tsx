import { BackLink } from "@/app/back-link";
import { starterGroups, STARTER_TITLE } from "@/lib/starter-pantry";
import { StarterPicker } from "./picker";

export default function StarterPage() {
  return (
    <main>
      <BackLink href="/inventory" />
      <header className="room-header" data-paint="sage">
        <h1>{STARTER_TITLE}</h1>
      </header>
      <StarterPicker groups={starterGroups()} />
    </main>
  );
}
