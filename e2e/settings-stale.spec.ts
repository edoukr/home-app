import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("settings: a save from an older open form keeps the other person's value", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await signIn(a);
  await signIn(b);
  await a.goto("/settings/shopping");
  await b.goto("/settings/shopping");
  try {
    await b.getByLabel("להכניס לרשימה מה שייגמר בתוך כמה ימים").fill("5");
    await b.getByRole("button", { name: "שמירה" }).click();
    await expect(b.getByText("נשמר")).toBeVisible();

    await a.getByText("מתקדם").click();
    await a.getByLabel("כמה ימים אחורה להסתכל כדי להבין כמה מהר נגמר").fill("90");
    await a.getByRole("button", { name: "שמירה" }).click();
    await expect(a.getByText("נשמר")).toBeVisible();

    await a.reload();
    await expect(a.getByLabel("להכניס לרשימה מה שייגמר בתוך כמה ימים")).toHaveValue("5");
    await a.getByText("מתקדם").click();
    await expect(a.getByLabel("כמה ימים אחורה להסתכל כדי להבין כמה מהר נגמר")).toHaveValue("90");
  } finally {
    await a.reload();
    await a.getByRole("button", { name: "חזרה לברירות מחדל" }).click();
    await a.getByRole("button", { name: "כן, לאפס" }).click();
  }
});
