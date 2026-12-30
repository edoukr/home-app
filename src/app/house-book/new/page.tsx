import { BackLink } from "@/app/back-link";
import { ApplianceForm, EMPTY_VALUES } from "../appliance-form";

export const metadata = { title: "פריט חדש" };

export default function NewAppliancePage() {
  return (
    <main>
      <BackLink href="/house-book" />
      <header className="room-header" data-paint="rose">
        <h1>פריט חדש</h1>
      </header>
      <ApplianceForm initial={EMPTY_VALUES} />
    </main>
  );
}
