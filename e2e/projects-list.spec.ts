import { expect, test, type Page } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

async function addProject(page: Page, name: string, status: "רעיון" | "בעבודה") {
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("radio", { name: status }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
}

test("projects: the list comes first, with no tiles and no counts, done is folded, + פרויקט is at the bottom", async ({ page }) => {
  await signIn(page);
  const id = uid();
  const working = `בעבודה ${id}`;
  const idea = `רעיון ${id}`;
  const finished = `גמור ${id}`;

  await addProject(page, idea, "רעיון");
  await addProject(page, working, "בעבודה");
  await addProject(page, finished, "בעבודה");
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "הושלם" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("status-line")).toContainText("הושלם");

  await page.goto("/projects");
  // No status tiles, no filter, no counts in the headers.
  await expect(page.locator(".proj-tiles")).toHaveCount(0);
  await expect(page.getByTestId("tile-active")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "בעבודה", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "רעיונות", exact: true })).toBeVisible();
  await expect(page.getByText(/\(\d+\)/)).toHaveCount(0);

  // The list is the first thing under the tabs.
  await expect(page.getByTestId("active-projects").getByText(working)).toBeVisible();
  await expect(page.getByTestId("idea-projects").getByText(idea)).toBeVisible();

  // Done is folded until it is opened.
  await expect(page.getByTestId("done-projects")).toBeHidden();
  await page.getByText("הושלמו", { exact: true }).click();
  await expect(page.getByTestId("done-projects").getByText(finished)).toBeVisible();

  // "+ פרויקט" is the full-width action at the bottom, under the list.
  const action = page.getByTestId("bottom-action");
  await expect(action).toHaveText("+ פרויקט");
  const list = await page.getByTestId("active-projects").boundingBox();
  const button = await action.boundingBox();
  expect(button!.y).toBeGreaterThan(list!.y);
  await shot(page, "projects-list");

  // An old filter link shows everything, not an empty page.
  await page.goto("/projects?show=active");
  await expect(page.getByTestId("active-projects").getByText(working)).toBeVisible();
  await expect(page.getByTestId("idea-projects").getByText(idea)).toBeVisible();
});

test("projects: cards are paper with an ink wall, active has a rose edge, a name-only idea is a 56px row, picked chip is rose", async ({ page }) => {
  await signIn(page);
  const id = uid();
  const idea = `רעיון צבע ${id}`;
  const working = `בעבודה צבע ${id}`;
  await addProject(page, idea, "רעיון");
  await addProject(page, working, "בעבודה");

  await page.goto("/projects/new");
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await expect(page.locator(".chip input:checked + span")).toHaveCSS("background-color", "rgb(255, 143, 171)");

  await page.goto("/projects");
  const ideaCard = page.locator(".proj-card", { hasText: idea });
  const workCard = page.locator(".proj-card", { hasText: working });
  await expect(ideaCard).toHaveCSS("background-color", "rgb(255, 248, 236)");
  await expect(ideaCard).toHaveCSS("border-inline-start-style", "solid");
  await expect(ideaCard).toHaveCSS("border-inline-start-color", "rgb(15, 46, 74)");
  expect((await ideaCard.boundingBox())?.height).toBeCloseTo(56, 0);
  await expect(workCard).toHaveCSS("background-color", "rgb(255, 248, 236)");
  await expect(workCard).toHaveCSS("border-inline-start-width", "6px");
  await expect(workCard).toHaveCSS("border-inline-start-color", "rgb(255, 143, 171)");
  await shot(page, "projects-paper-cards");
});
