import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { ConfirmDelete } from "@/app/projects/confirm-delete";
import { getDb } from "@/lib/db";
import { getRepair } from "@/lib/repairs";
import { deleteRepairAction } from "../actions";
import { RepairForm } from "../repair-form";

export default async function EditRepairPage({ params }: PageProps<"/repairs/[id]">) {
  await connection();
  const { id } = await params;
  const repair = await getRepair(getDb(), id);
  if (!repair) notFound();

  return (
    <main>
      <BackLink href="/chores" />
      <header className="room-header" data-paint="rose">
        <h1>{repair.name}</h1>
      </header>
      <RepairForm id={repair.id} initial={{ name: repair.name, note: repair.note }} />
      <div className="chore-delete">
        <ConfirmDelete action={deleteRepairAction} fields={{ id: repair.id }} label="מחיקת תיקון" question="למחוק את התיקון?" />
      </div>
    </main>
  );
}
