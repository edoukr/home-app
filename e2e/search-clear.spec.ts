import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("search fields hide the browser's native blue clear button", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings/audit");
  const search = page.getByLabel("חיפוש").first();
  await search.fill("חלב");
  // getComputedStyle does not report vendor pseudo-elements reliably, so look for the live rule.
  const hidden = await page.evaluate(() =>
    [...document.styleSheets].some((sheet) =>
      [...sheet.cssRules].some((r) => r instanceof CSSStyleRule && r.selectorText.includes("::-webkit-search-cancel-button") && r.style.display === "none"),
    ),
  );
  expect(hidden).toBe(true);
});
