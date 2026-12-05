import { BackLink } from "@/app/back-link";

export const metadata = { title: "פרטיות · בית" };
// The layout reads the session (for the feedback button), so this page can't be prerendered.
export const dynamic = "force-dynamic";

/** Public privacy page. Google needs it to publish the OAuth app (Gmail connect). */
export default function PrivacyPage() {
  return (
    <main>
      <BackLink href="/" />
      <h1>פרטיות</h1>
      <p>&quot;בית&quot; היא אפליקציה פרטית לשני אנשים שגרים יחד. אין בה משתמשים אחרים.</p>
      <h2 className="section-title">מה נשמר</h2>
      <p>הוצאות, מלאי, פרויקטים והגדרות שאנחנו מכניסים, ותנועות מהבנק דרך רייזאפ.</p>
      <h2 className="section-title">Gmail</h2>
      <p>
        אם מחברים Gmail, האפליקציה קוראת רק מיילים מכתובות של חנויות שהגדרנו, כדי להוציא מהן פירוט של
        הזמנה. היא לא שולחת מיילים, לא מוחקת ולא משנה דבר. אפשר לנתק בכל רגע בניהול.
      </p>
      <h2 className="section-title">שיתוף</h2>
      <p>
        המידע לא נמכר ולא משותף. הוא נשמר בשירות <bdi>Google Cloud</bdi>. טקסט של הזמנות נשלח לשירות <bdi>Gemini</bdi> (<bdi>Vertex AI</bdi>) כדי
        להבין אותו, ולא משמש לאימון.
      </p>
      <h2 className="section-title">מחיקה</h2>
      <p>אפשר למחוק כל פריט באפליקציה, ולנתק Gmail ורייזאפ בכל רגע.</p>
    </main>
  );
}
