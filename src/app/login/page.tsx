import Link from "next/link";
import { signIn } from "@/auth";
import { safeNext } from "@/lib/mcp-oauth";
import { FloorPlan } from "../floor-plan";

export const metadata = { title: "כניסה" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, next } = await searchParams;
  const redirectTo = safeNext(next);

  return (
    <main className="login">
      <FloorPlan painted={false} />
      <div>
        <h1>בית</h1>
        <p>הוצאות, מצרכים, פרויקטים והבית עצמו. בשביל שנינו.</p>
      </div>
      {error && (
        <p className="error" role="alert">
          חשבון ה-Google הזה לא ברשימה. צריך להתחבר עם אחד החשבונות שלנו.
        </p>
      )}
      <form
        action={async () => {
          "use server";
          await signIn("google", { redirectTo });
        }}
      >
        <button className="button" type="submit">התחברות עם Google</button>
      </form>
      <p><Link href="/privacy" className="text-button">פרטיות</Link></p>
    </main>
  );
}
