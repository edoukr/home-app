import { expect, test } from "@playwright/test";
import { hydrateOnGoto, shot, signIn } from "./helpers";

// The decision deck comes from the fake server (e2e/fake-riseup.mjs), posing as the
// deck branch and GitHub. Each run makes its own deck id, so its picks start empty.
const FAKE = "http://localhost:3101";

test("decisions: the deck shows each proposal; a tap or words decide, and filters keep the decided ones aside", async ({ page }) => {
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

  // An answer in words instead of an option: it goes to the build queue as Edo's words.
  await second.getByText("לענות במילים").click();
  await second.getByRole("button", { name: "לשלוח תשובה" }).click();
  await expect(second.getByRole("alert")).toHaveText("כתבו תשובה לפני השליחה");
  await second.getByRole("textbox", { name: "תשובה במילים" }).fill("בלי שמות, אבל עם הצבע של החדר");
  await second.getByRole("button", { name: "לשלוח תשובה" }).click();
  await expect(second.getByRole("status")).toHaveText("נשלחה תשובה במילים. נכנס לתור הבנייה.");
  await expect(second.getByRole("alert")).toHaveCount(0);
  expect((await sent()).at(-1)).toEqual({ issue: 9002, pick: "text", text: "בלי שמות, אבל עם הצבע של החדר", rule: 2, deck: id });
  await shot(page, "decisions-words");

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

  // Cards picked on this visit stayed in view. After a reload, decided ones leave "מחכות".
  await signIn(page, "partner@example.com");
  await page.goto("/settings/decisions");
  await expect(page.getByTestId("deck-summary")).toContainText("הכול הוחלט");
  const statuses = page.getByRole("navigation", { name: "סטטוס" });
  await expect(statuses.getByRole("button", { name: "מחכות" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("deck-empty")).toHaveText("אין הצעות שמחכות להחלטה.");
  await expect(page.getByTestId("deck-9001")).toHaveCount(0);

  // The picks stay, for both people, under their status.
  await statuses.getByRole("button", { name: "הוחלט" }).click();
  await expect(page).toHaveURL(/\/settings\/decisions\?status=decided$/);
  await expect(page.getByTestId("deck-9001").getByRole("button", { name: /להשאיר את האישור/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("deck-9003")).toBeVisible();
  await expect(page.getByTestId("deck-9002")).toHaveCount(0);

  // Type and page: only what this status has.
  const kinds = page.getByRole("group", { name: "סוג" });
  await expect(kinds.getByRole("button")).toHaveText(["הכול", "שימוש", "טכני"]);
  await expect(page.getByRole("group", { name: "דף" }).getByRole("button")).toHaveText(["הכול", "שירות", "בלי מסך"]);
  await kinds.getByRole("button", { name: "טכני" }).click();
  await expect(page).toHaveURL(/\?status=decided&kind=dev$/);
  await expect(page.getByTestId("deck-9001")).toHaveCount(0);
  await expect(page.getByTestId("deck-9003")).toBeVisible();
  await shot(page, "decisions-filters");

  // The filter is in the address, so a reload keeps it.
  await page.reload();
  await expect(kinds.getByRole("button", { name: "טכני" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("deck-9003")).toBeVisible();
  await expect(page.getByTestId("deck-9001")).toHaveCount(0);

  await statuses.getByRole("button", { name: "לא לבנות" }).click();
  await expect(page.getByTestId("deck-empty")).toHaveText("אין כאן הצעות.");
  await kinds.getByRole("button", { name: "הכול" }).click();
  await expect(page.getByTestId("deck-9002")).toBeVisible();
  await expect(page.getByTestId("deck-9002").getByRole("button", { name: "לא לבנות" })).toHaveAttribute("aria-pressed", "true");
});
