import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { ConfirmDelete } from "@/app/projects/confirm-delete";
import { getDb } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { getAppliance } from "@/lib/house-book";
import { deleteApplianceAction } from "../actions";
import { ApplianceForm } from "../appliance-form";

export const metadata = { title: "ספר הבית" };

export default async function EditAppliancePage({ params }: PageProps<"/house-book/[id]">) {
  await connection();
  const { id } = await params;
  const a = await getAppliance(getDb(), id);
  if (!a) notFound();

  return (
    <main>
      <BackLink href="/house-book" />
      <header className="room-header" data-paint="rose">
        <h1>{a.name}</h1>
      </header>
      <ApplianceForm
        id={a.id}
        initial={{
          name: a.name,
          place: a.place,
          boughtOn: a.boughtOn ? formatDate(a.boughtOn) : "",
          warrantyUntil: a.warrantyUntil ? formatDate(a.warrantyUntil) : "",
          techName: a.techName,
          techPhone: a.techPhone,
          notes: a.notes,
          maintTask: a.maintTask,
          maintEvery: a.maintMonths ? String(a.maintMonths) : "",
        }}
      />
      <div className="chore-delete">
        <ConfirmDelete action={deleteApplianceAction} fields={{ id: a.id }} label="מחיקת פריט" question="למחוק את הפריט (והמטלה שלו)?" />
      </div>
    </main>
  );
}
