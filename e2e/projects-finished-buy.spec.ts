import { expect, test } from "@playwright/test";
import { signIn, uid } from "./helpers";

test("a to-buy item on a finished project is refused with a line", async ({ page }) => {
  await signIn(page);
  const name = `גינה ${uid()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("project-toast")).toContainText("הפרויקט נוסף");
  await page.getByRole("button", { name: "סיימנו" }).click();
  await expect(page.getByTestId("status-line")).toContainText("הושלם");
  const buy = page.getByTestId("list-buy");
  await buy.getByLabel("פריט לקנייה").fill("שתילי בזיליקום");
  await buy.getByRole("button", { name: "הוספה" }).click();
  await expect(buy.getByRole("alert")).toContainText("הפרויקט הושלם. כדי לקנות, מחזירים אותו לעבודה");
  await expect(buy.getByText("שתילי בזיליקום", { exact: true })).toHaveCount(0);
});
