import Link from "next/link";

export default function NotFound() {
  return (
    <main>
      <h1>הדף לא נמצא</h1>
      <p>הקישור הזה לא קיים יותר, או שיש בו טעות.</p>
      <Link className="button" href="/">חזרה לבית</Link>
    </main>
  );
}
