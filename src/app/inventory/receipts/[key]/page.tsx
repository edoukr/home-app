import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { getDb } from "@/lib/db";
import { safeFrom, withFrom } from "@/lib/nav";
import { loadReceiptDetail, receiptHref } from "@/lib/receipt-history";
import { OrphanButtons } from "../orphan-buttons";

export const metadata = { title: "קבלה" };

/** One receipt: the photo, the expense it made and what each line did to the pantry. */
export default async function ReceiptPage(props: PageProps<"/inventory/receipts/[key]">) {
  await connection();
  const [{ key }, query] = await Promise.all([props.params, props.searchParams]);
  const from = safeFrom(query.from);
  const receipt = await loadReceiptDetail(getDb(), key);
  if (!receipt) notFound();
  const here = receiptHref(key);
  return (
    <main>
      <BackLink href="/inventory/receipts" from={from} />
      <header className="room-header" data-paint="sage">
        <h1>{receipt.store}</h1>
      </header>
      <div className="receipt-facts" data-testid="receipt-facts">
        {receipt.total && <strong className="receipt-total">{receipt.total}</strong>}
        <span>
          {receipt.kind}
          {receipt.date && ` · ${receipt.date}`}
        </span>
        <span>{receipt.saved}</span>
        {receipt.status && <span data-testid="receipt-status">{receipt.status}</span>}
        {receipt.orphan && <OrphanButtons id={receipt.id} total={receipt.total} store={receipt.store} back={here} />}
        {receipt.expenseHref && (
          <Link href={withFrom(receipt.expenseHref, here)} className="text-button" data-testid="receipt-expense">
            להוצאה ←
          </Link>
        )}
      </div>
      {receipt.groups.map((g) => (
        <section key={g.title} className="sync-day">
          <h2 className="sync-day-title">{g.title}</h2>
          <ul className="receipt-lines" data-testid="receipt-lines">
            {g.lines.map((l, i) => (
              <li key={i} className="receipt-line">
                <span>{l.name}</span>
                {l.text && <span className="receipt-line-amount">{l.text}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {receipt.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private photo behind login, served as is
        <img src={receipt.photo} alt={`צילום הקבלה מ${receipt.store}`} className="receipt-photo-full" data-testid="receipt-image" />
      ) : (
        receipt.kind === "צילום" && <p className="field-hint" data-testid="receipt-no-photo">התמונה לא נשמרה</p>
      )}
    </main>
  );
}
