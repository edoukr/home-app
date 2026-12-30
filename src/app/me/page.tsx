import { BackLink } from "@/app/back-link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { auth, signOut } from "@/auth";
import { Avatar } from "@/app/avatar";
import { ConfirmAction } from "@/app/confirm-action";
import { requireAdmin } from "@/app/settings/require-admin";
import { HomeActionsForm } from "@/app/settings/home-actions-form";
import { ManageRow } from "@/app/settings/manage-row";
import { PersonForm } from "@/app/settings/person-form";
import { getDb } from "@/lib/db";
import { appOrigin } from "@/lib/app-origin";
import { loadMeView } from "@/lib/me";
import { MCP_PATH } from "@/lib/mcp-oauth";
import { riseupConfigured } from "@/lib/riseup";
import { disconnectClaudeAction } from "./actions";
import { ThemeForm } from "./theme-form";

export const metadata = { title: "שלי" };

/** "שלי": the signed-in person's own photo, name, connections and home buttons. */
export default async function MePage() {
  await connection();
  const email = await requireAdmin();
  const session = await auth();
  const view = await loadMeView(getDb(), email, session?.user?.name, riseupConfigured(process.env));
  return (
    <main>
      <BackLink href="/" />
      <header className="room-header" data-paint="sky">
        <h1>שלי</h1>
      </header>

      <section className="me-card" data-testid="me-card">
        <Avatar name={view.name} image={session?.user?.image} size="large" />
        <div className="me-who">
          <strong data-testid="me-name">{view.name}</strong>
          <span dir="ltr" data-testid="me-email">{email}</span>
        </div>
      </section>

      <section aria-labelledby="name-title" data-testid="me-name-form">
        <h2 id="name-title" className="section-title">השם שלי</h2>
        <ul className="manage-list">
          <li className="manage-row">
            <PersonForm name={view.name} />
          </li>
        </ul>
      </section>

      <h2 className="section-title">החיבורים שלי</h2>
      <ul className="manage-list" data-testid="connections">
        {view.connections.map((l) => <ManageRow key={l.key} line={l} testId={`conn-${l.key}`} />)}
        <ManageRow line={{ key: "claude", title: "Claude", text: view.claude ? "מחובר" : "לא מחובר", href: "", failed: false }} testId="conn-claude" />
      </ul>
      {view.claude ? (
        <ConfirmAction action={disconnectClaudeAction} label="נתק את Claude" question="לנתק את Claude? עד חיבור חדש הגישה שלו לאפליקציה נחסמת" confirmLabel="כן, לנתק" />
      ) : (
        <p data-testid="claude-how">
          <small>
            לחיבור: ב-Claude מוסיפים מחבר מותאם אישית עם הכתובת <span dir="ltr">{`${appOrigin(await requestOrigin())}${MCP_PATH}`}</span>
          </small>
        </p>
      )}

      <section aria-labelledby="mine-title" data-testid="mine">
        <h2 id="mine-title" className="section-title">במסך הבית שלי</h2>
        <HomeActionsForm hidden={view.hidden} />
        <ul className="manage-list">
          <ManageRow line={{ key: "notifications", title: "התראות", text: "מה מגיע לטלפון שלך", href: "/settings/notifications", failed: false }} testId="mine-notifications" />
        </ul>
      </section>

      <ThemeForm theme={view.theme} />

      <div className="manage-version manage-foot">
        <form
          action={async () => {
            "use server";
            await signOut({ redirectTo: "/login" });
          }}
        >
          <button className="text-button" type="submit">התנתקות</button>
        </form>
      </div>
    </main>
  );
}

/** This request's own origin, for the address to add in Claude (production uses AUTH_URL). */
async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  return `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
}
