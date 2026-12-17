import { expect, test, type Page } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

async function addProject(page: Page, name: string) {
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/(?!new)[^/]+$/);
  return page.url();
}

test("projects in work are ordered by last activity", async ({ page }) => {
  await signIn(page);
  const id = uid();
  // "א" sorts before "ת" A-Z, so only activity can put the second one first.
  const older = `א שיפוץ ${id}`;
  const newer = `ת צביעה ${id}`;
  const olderUrl = await addProject(page, older);
  await addProject(page, newer);

  const list = page.getByTestId("active-projects");
  const names = async () => (await list.getByRole("link").allInnerTexts()).filter((n) => n.includes(id));

  await page.goto("/projects");
  expect(await names()).toHaveLength(2);
  expect((await names())[0]).toContain(newer);

  // A task on the older project brings it to the top.
  await page.goto(olderUrl);
  await page.getByRole("link", { name: "הוספת משימה ראשונה" }).click();
  const tasks = page.getByTestId("list-task");
  await tasks.getByLabel("משימה חדשה").fill("לבחור אריחים");
  await tasks.getByRole("button", { name: "הוספה" }).click();
  await expect(tasks.getByText("לבחור אריחים")).toBeVisible();

  await page.goto("/projects");
  expect((await names())[0]).toContain(older);
  await shot(page, "projects-by-activity");
});
