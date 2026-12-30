import { requireAdmin } from "@/app/settings/require-admin";
import { BackLink } from "@/app/back-link";
import Link from "next/link";
import { RefreshOnMount } from "../../refresh-on-mount";
import { safeFrom } from "@/lib/nav";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { CATEGORIES } from "@/lib/inventory";
import { categoryDefaults, KINDS, listStores, projectDefaultStore, sendersText, storeVersion } from "@/lib/stores";
import { ConfirmDelete } from "../../../projects/confirm-delete";
import { deleteStoreAction } from "../actions";
import { StoreForm } from "../store-form";

export async function generateMetadata(props: PageProps<"/settings/stores/[id]">) {
  await connection();
  const id = (await props.params).id;
  const store = (await listStores(getDb())).find((s) => s.id === id);
  return { title: store?.name ?? "עריכת מקום קנייה" };
}

export default async function EditStorePage(props: PageProps<"/settings/stores/[id]">) {
  const from = safeFrom((await props.searchParams).from);
  await connection();
  await requireAdmin();
  const id = (await props.params).id;
  const stores = await listStores(getDb());
  const store = stores.find((s) => s.id === id);
  if (!store) {
    // Deleted on the other phone: say so and keep the person in ניהול.
    return (
      <main>
        <BackLink href="/settings/stores" from={from} />
        <header className="room-header" data-paint="sky"><h1>מקום הקנייה נמחק</h1></header>
        <RefreshOnMount />
        <p className="todo-empty" data-testid="store-gone"><Link href="/settings/stores">למקומות קנייה</Link></p>
      </main>
    );
  }
  // Owners of the categories, except this store itself.
  const owners = categoryDefaults(stores.filter((s) => s.id !== store.id));
  return (
    <main>
      <BackLink href="/settings/stores" from={from} />
      <header className="room-header" data-paint="sky">
        <h1>עריכת מקום קנייה</h1>
      </header>
      <StoreForm
        from={from}
        id={store.id}
        version={storeVersion(store)}
        kinds={KINDS}
        categories={CATEGORIES}
        owners={owners}
        projectOwner={projectDefaultStore(stores.filter((s) => s.id !== store.id))?.name}
        initial={{ name: store.name, kind: store.kind, website: store.website, note: store.note, categories: store.categories, isProjectDefault: store.isProjectDefault, senders: sendersText(store.senders) }}
      />
      <div className="danger-zone">
        <ConfirmDelete
          action={deleteStoreAction}
          fields={{ id: store.id, ...(from ? { from } : {}) }}
          label="מחיקת מקום קנייה"
          question="למחוק? פריטים שהיו שלו יחזרו לברירת המחדל של הקטגוריה."
        />
      </div>
    </main>
  );
}
