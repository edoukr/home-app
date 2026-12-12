import { expect, test } from "@playwright/test";
import { hydrateOnGoto, shot, signIn } from "./helpers";

// The decision deck comes from the fake server (e2e/fake-riseup.mjs), posing as the
// deck branch and GitHub. Each run makes its own deck id, so its picks start empty.
const FAKE = "http://localhost:3101";

test("decisions: the deck shows each proposal; a tap picks, closes or keeps it for later", async ({ page }) => {
  hydrateOnGoto(page);
  const id = `20${30 + Math.floor(Math.random() * 60)}-0${1 + Math.floor(Math.random() * 9)}-1${Math.floor(Math.random() * 9)}`;
  await page.request.post(`${FAKE}/__deck?id=${id}`);
  await signIn(page);

  await page.goto("/settings");
  await page.getByTestId("app-decisions").getByRole("link").click();
  await expect(page).toHaveURL(/\/settings\/decisions$/);
  await expect(page.getByRole("heading", { name: "החלטות", level: 1 })).toBeVisible();
  await expect(page.getByTestId("deck-summary")).toContainText("3 מחכות להחלטה");
  await expect(page.getByTestId("deck-waiting")).toHaveText("עוד 3 הצעות בהכנה: יגיעו בחבילה הבאה.");

  const first = page.getByTestId("deck-9001");
  await expect(first.getByRole("heading", { name: "מחיקת מטלה: ביטול במקום אישור" })).toBeVisible();
  await expect(first).toContainText("מרוויחים: שניכם");
  await expect(first.getByRole("img", { name: "המסך היום" })).toBeVisible();
  await expect(first.getByRole("img", { name: "הדמיה של המסך אחרי השינוי" })).toBeVisible();
  await expect(first.getByRole("link", { name: "Material Design: Snackbar" })).toHaveAttribute("href", "https://m3.material.io/components/snackbar");
  await expect(first.getByRole("button", { name: /הודעת ביטול/ })).toContainText("מומלץ");
  await shot(page, "decisions");

  // Pick the recommended option: it goes to the build queue with the option text.
  await first.getByRole("button", { name: /הודעת ביטול/ }).click();
  await expect(first.getByRole("status")).toHaveText("נבחרה אפשרות א: הודעת ביטול ל-10 שניות, בלי אישור. נכנס לתור הבנייה.");
  await expect(first.getByRole("button", { name: /הודעת ביטול/ })).toHaveAttribute("aria-pressed", "true");
  await expect(first.getByText("אפשר לשנות עד שהבנייה מתחילה")).toBeVisible();

  const sent = async () =>
    ((await (await page.request.get(`${FAKE}/__state`)).json()).dispatches as { ref: string; inputs: { decision: string } }[])
      .map((d) => JSON.parse(d.inputs.decision))
      .filter((d) => d.deck === id);
  expect(await sent()).toEqual([{ issue: 9001, pick: "option", option: "A. הודעת ביטול ל-10 שניות, בלי אישור", deck: id }]);

  // Changed mind before the build started: the new option goes to the queue too.
  await first.getByRole("button", { name: /להשאיר את האישור/ }).click();
  await expect(first.getByRole("status")).toHaveText("נבחרה אפשרות ב: להשאיר את האישור, עם שם המטלה. נכנס לתור הבנייה.");
  await expect(first.getByRole("button", { name: /הודעת ביטול/ })).toHaveAttribute("aria-pressed", "false");
  expect((await sent()).at(-1)).toEqual({ issue: 9001, pick: "option", option: "B. להשאיר את האישור, עם שם המטלה", deck: id });

  // A rule change: "later" keeps it open, then "no" closes it.
  const second = page.getByTestId("deck-9002");
  await expect(second).toContainText("מרוויחה: דפנה");
  await expect(second).toContainText("משנה את כלל 2 בכללי המוצר");
  await second.getByRole("button", { name: "אחר כך" }).click();
  await expect(second.getByRole("status")).toHaveText("נשאר לחבילה הבאה");
  await expect(second.getByRole("button", { name: "אחר כך" })).toHaveAttribute("aria-pressed", "true");
  expect(await sent()).toHaveLength(2);

  await second.getByRole("button", { name: "לא לבנות" }).click();
  await expect(second.getByRole("status")).toHaveText("נסגר. לא נבנה.");
  expect((await sent()).at(-1)).toEqual({ issue: 9002, pick: "no", rule: 2, deck: id });

  // Once the build started, a pick can't change any more.
  const third = page.getByTestId("deck-9003");
  await third.getByRole("button", { name: /הודעת ביטול/ }).click();
  await expect(third.getByRole("status")).toContainText("נבחרה אפשרות א");
  // (the fake GitHub says 9003 is being built)
  await third.getByRole("button", { name: "לא לבנות" }).click();
  await expect(third.getByRole("alert")).toHaveText("הבנייה כבר התחילה. שינוי ייכנס כתיקון.");
  await expect(third.getByRole("status")).toContainText("נבחרה אפשרות א");

  // The picks stay after a reload, for both people.
  await signIn(page, "partner@example.com");
  await page.goto("/settings/decisions");
  await expect(page.getByTestId("deck-summary")).toContainText("הכול הוחלט");
  await expect(page.getByTestId("deck-9001").getByRole("button", { name: /להשאיר את האישור/ })).toHaveAttribute("aria-pressed", "true");
});
