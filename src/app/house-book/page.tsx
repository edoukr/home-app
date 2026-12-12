import Link from "next/link";
import { connection } from "next/server";
import { BackLink } from "@/app/back-link";
import { RoomTabs } from "@/app/room-tabs";
import { RoomBand } from "@/app/room-band";
import { BottomAction } from "@/app/bottom-action";
import { safeFrom } from "@/lib/nav";
import { getDb } from "@/lib/db";
import { todayIso } from "@/lib/expenses";
import { listAppliances, rowOf, telHref } from "@/lib/house-book";

export default async function HouseBookPage(props: PageProps<"/house-book">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const today = todayIso(new Date());
  const rows = (await listAppliances(getDb())).map((a) => rowOf(a, today));

  return (
    <main>
      <BackLink href="/chores" from={from} />
      <RoomBand room="service" paint="rose" title="שירות" />
      <RoomTabs room="service" current="book" />
      <BottomAction href="/house-book/new">+ פריט</BottomAction>
      {rows.length === 0 ? (
        <div className="empty">
          <strong>הספר ריק</strong>
          מוסיפים מכשיר או מערכת בבית, עם האחריות והטכנאי, כדי למצוא אותם מהר.
        </div>
      ) : (
        <ul className="chore-rows">
          {rows.map((r) => (
            <li key={r.id} className="book-row" data-testid="book-row">
              <Link href={`/house-book/${r.id}`} prefetch={false} className="chore-info">
                <span className="chore-name">{r.name}{r.place && <small className="chore-sub"> · {r.place}</small>}</span>
                <small className="chore-sub" data-tone={r.tone} data-testid="book-warranty">{r.warranty}</small>
                {r.upkeep && <small className="chore-sub">{r.upkeep}</small>}
              </Link>
              {r.techPhone && (
                <a href={telHref(r.techPhone)} className="button book-call" aria-label={`התקשרות לטכנאי: ${r.techName || r.name}`}>
                  {r.techName ? `${r.techName} · ` : ""}
                  <bdi>{r.techPhone}</bdi>
                </a>
              )}
              {!r.techPhone && r.techName && <small className="chore-sub">טכנאי: {r.techName}</small>}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
