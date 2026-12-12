import { BackLink } from "@/app/back-link";
import { RepairForm } from "../repair-form";

export default function NewRepairPage() {
  return (
    <main>
      <BackLink href="/chores" />
      <header className="room-header" data-paint="rose">
        <h1>תיקון חדש</h1>
      </header>
      <RepairForm initial={{ name: "", note: "" }} />
    </main>
  );
}
