import { BackLink } from "@/app/back-link";
import { ConfirmAction } from "@/app/confirm-action";
import { OneTimeNote } from "@/app/one-time-note";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { CONNECT_MESSAGES, loadGmailView } from "@/lib/gmail-accounts";
import { oauthConfigured } from "@/lib/gmail-oauth";
import { disconnectFromPrivacyAction } from "./actions";

export const metadata = { title: "פרטיות · בית" };
// The layout reads the session (for the feedback button), so this page can't be prerendered.
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ gmail?: string }> };

/** Public privacy page. Google needs it to publish the OAuth app (Gmail connect). */
export default async function PrivacyPage({ searchParams }: Props) {
  const email = (await auth())?.user?.email;
  const view = email && oauthConfigured() ? await loadGmailView(getDb(), email) : undefined;
  const message = CONNECT_MESSAGES[(await searchParams).gmail ?? ""];
  return (
    <main>
      <BackLink href="/" />
      <header className="room-header" data-paint="sky">
        <h1>פרטיות</h1>
      </header>
      <p>&quot;בית&quot; היא אפליקציה פרטית לשני אנשים שגרים יחד. אין בה משתמשים אחרים.</p>
      <h2 className="section-title">מה נשמר</h2>
      <p>הוצאות, מלאי, פרויקטים והגדרות שאנחנו מכניסים, ותנועות מהבנק דרך רייזאפ.</p>
      <p>
        צילומי פרויקטים וצילומי קבלות שמעלים נשמרים ב<bdi>Google Cloud</bdi>, צילום קבלה יחד עם רשומת
        הקבלה, עד שמוחקים אותה. מי שמאשר התראות בטלפון שומר באפליקציה
        כתובת למכשיר שלו, כדי לשלוח לו התראה.
      </p>
      <h2 className="section-title">Gmail</h2>
      <p>
        אם מחברים Gmail, האפליקציה קוראת רק מיילים מכתובות של חנויות שהגדרנו, כדי להוציא מהן פירוט של
        הזמנה. היא לא שולחת מיילים, לא מוחקת ולא משנה דבר. אפשר לנתק בכל רגע, כאן בדף הזה.
      </p>
      {message && <OneTimeNote text={message} cleanPath="/privacy" className="copy-status" />}
      {view && (
        <section data-testid="privacy-gmail">
          <p className="sync-status" data-testid="privacy-gmail-status" data-state={view.state}>{view.text}</p>
          {view.state !== "connected" && (
            <form action="/api/gmail/connect" method="get">
              <input type="hidden" name="from" value="/privacy" />
              <button type="submit" className="button">{view.state === "reauth" ? "חבר מחדש" : "חבר Gmail"}</button>
            </form>
          )}
          {view.state !== "none" && (
            <ConfirmAction action={disconnectFromPrivacyAction} label="נתק את המייל" question="לנתק את המייל? קבלות חדשות לא ייקלטו" confirmLabel="כן, לנתק" />
          )}
        </section>
      )}
      <h2 className="section-title">שיתוף</h2>
      <p>
        המידע לא נמכר ולא משותף עם אף אחד, חוץ ממה שמפורט כאן. הוא נשמר בשירות <bdi>Google Cloud</bdi>. טקסט של הזמנות וצילומי קבלות נשלחים לשירות <bdi>Gemini</bdi> (<bdi>Vertex AI</bdi>) כדי
        לקרוא אותם, ולא משמשים לאימון.
      </p>
      <p>
        מי שמחבר את <bdi>Claude</bdi> (<bdi>Anthropic</bdi>) לאפליקציה מאשר זאת במסך &quot;חיבור Claude&quot;. רק אז
        מה שהוא מבקש לקרוא (רשימת קניות, מלאי, ארוחות, מטלות וחנויות) נשלח אל <bdi>Claude</bdi>. אפשר לנתק בכל רגע
        ב&quot;נתק את Claude&quot; בדף &quot;שלי&quot;.
      </p>
      <h2 className="section-title">מחיקה</h2>
      <p>אפשר למחוק כל פריט באפליקציה, ולנתק Gmail ורייזאפ בכל רגע.</p>
    </main>
  );
}
