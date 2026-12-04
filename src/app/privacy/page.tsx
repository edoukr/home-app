import Link from "next/link";

export const metadata = { title: "פרטיות · בית" };

/** Public privacy page. Google needs it to publish the OAuth app (Gmail connect). */
export default function PrivacyPage() {
  return (
    <main>
      <Link href="/" className="back">→ בית</Link>
      <h1>פרטיות</h1>
      <p>&quot;בית&quot; היא אפליקציה פרטית לשני אנשים שגרים יחד. אין בה משתמשים אחרים.</p>
      <h2 className="section-title">מה נשמר</h2>
      <p>הוצאות, מלאי, פרויקטים והגדרות שאנחנו מכניסים, ותנועות מהבנק דרך ריסאפ.</p>
      <h2 className="section-title">Gmail</h2>
      <p>
        אם מחברים Gmail, האפליקציה קוראת רק מיילים מכתובות של חנויות שהגדרנו, כדי להוציא מהן פירוט של
        הזמנה. היא לא שולחת מיילים, לא מוחקת ולא משנה דבר. אפשר לנתק בכל רגע בניהול.
      </p>
      <h2 className="section-title">שיתוף</h2>
      <p>
        המידע לא נמכר ולא משותף. הוא נשמר ב-Google Cloud. טקסט של הזמנות נשלח ל-Gemini ב-Vertex AI כדי
        להבין אותו, ולא משמש לאימון.
      </p>
      <h2 className="section-title">מחיקה</h2>
      <p>אפשר למחוק כל פריט באפליקציה, ולנתק Gmail וריסאפ בכל רגע.</p>
    </main>
  );
}
