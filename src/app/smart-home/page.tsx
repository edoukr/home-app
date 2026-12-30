import { BackLink } from "@/app/back-link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { safeFrom } from "@/lib/nav";
import { FAILURE_TEXT, loadSmartHome } from "@/lib/smart-home";
import { loadPlan, planLayout } from "@/lib/smart-home-map";
import { loadLastScene } from "@/lib/smart-home-scenes";
import { RoomBand } from "../room-band";
import { SmartHome } from "./smart-home";

export const metadata = { title: "בית חכם" };

export default async function SmartHomePage(props: PageProps<"/smart-home">) {
  await connection();
  const from = safeFrom((await props.searchParams).from);
  const db = getDb();
  const [result, plan, lastScene] = await Promise.all([loadSmartHome(), loadPlan(db), loadLastScene(db)]);

  if (!result.ok) {
    return (
      <main>
        <BackLink href="/" from={from} />
        <RoomBand room="smart" paint="lilac" title="בית חכם" />
        <div className="empty" data-testid="ha-off">
          <strong>{FAILURE_TEXT[result.reason].title}</strong>
          {FAILURE_TEXT[result.reason].hint}
        </div>
      </main>
    );
  }

  return (
    <main>
      <BackLink href="/" from={from} />
      <SmartHome initial={result.view} layout={plan ? planLayout(plan) : null} lastScene={lastScene} />
    </main>
  );
}
