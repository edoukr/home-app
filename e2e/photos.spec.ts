import { expect, test } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { shot, signIn } from "./helpers";

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, crc]);
}

/** A colored gradient PNG, so the upload has something to resize and show. */
function png(width: number, height: number, tint: number): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      row[1 + x * 3] = (x * 255) / width;
      row[2 + x * 3] = (y * 255) / height;
      row[3 + x * 3] = tint;
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("add photos to a stage: resized to JPEG, shown in a strip, deleted after asking", async ({ page }) => {
  await signIn(page);
  const name = `חדר ילדים ${Date.now()}`;
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(name);
  await page.getByRole("radio", { name: "רעיון" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);

  // One add button next to the title; the photo goes to the current stage. Empty stages are not shown.
  const idea = page.getByTestId("photos-רעיון");
  const work = page.getByTestId("photos-בעבודה");
  await expect(idea).toHaveCount(0);
  await expect(page.getByLabel(/הוספת תמונה/)).toHaveCount(1);
  // A real button: solid ink with a key edge, not a dashed outline.
  const addButton = page.locator("label.photo-add-button");
  await expect(addButton).toHaveCSS("border-block-end-width", "4px");
  await expect(addButton).toHaveCSS("border-block-end-style", "solid");

  await page.getByLabel("הוספת תמונה: רעיון").setInputFiles({ name: "big.png", mimeType: "image/png", buffer: png(2400, 1200, 40) });
  const first = idea.getByRole("img", { name: "רעיון: תמונה 1" });
  await expect(first).toBeVisible();
  // The strip shows a small thumbnail; the full photo is resized on the phone: JPEG, long side 1600.
  const imageMeta = (url: string) =>
    page.evaluate(async (u) => {
      const blob = await (await fetch(u)).blob();
      const bmp = await createImageBitmap(blob);
      return { type: blob.type, width: bmp.width, height: bmp.height };
    }, url);
  const src = (await first.getAttribute("src")) as string;
  expect(src).toContain("size=thumb");
  expect(await imageMeta(src)).toEqual({ type: "image/jpeg", width: 360, height: 180 });

  // Tap opens the full photo on the same page; back returns to the project.
  const projectUrl = page.url();
  await idea.getByRole("button", { name: "פתיחת תמונה: רעיון: תמונה 1" }).click();
  const viewer = page.getByRole("dialog", { name: "תמונה" });
  const full = viewer.getByRole("img", { name: "רעיון: תמונה 1" });
  await expect(full).toBeVisible();
  expect(await imageMeta((await full.getAttribute("src")) as string)).toEqual({ type: "image/jpeg", width: 1600, height: 800 });
  expect(page.url()).toBe(projectUrl);
  await viewer.getByRole("button", { name: "סגירה" }).click();
  await expect(viewer).toBeHidden();
  await idea.getByRole("button", { name: "פתיחת תמונה: רעיון: תמונה 1" }).click();
  await expect(viewer).toBeVisible();
  await page.goBack();
  await expect(viewer).toBeHidden();
  await expect(page).toHaveURL(projectUrl);

  // Move on to בעבודה: the button now adds there, and the רעיון photos stay listed.
  await page.getByText("עריכת פרויקט").click();
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page.getByTestId("status-line")).toContainText("בעבודה");
  await expect(idea).toBeVisible();
  await expect(work).toHaveCount(0);
  await expect(page.getByTestId("photos-הושלם")).toHaveCount(0);

  // A file that is not an image says so (retrying can never work).
  const addBefore = (await addButton.boundingBox())!;
  await page.getByLabel("הוספת תמונה: בעבודה").setInputFiles({ name: "x.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 not a photo") });
  await expect(page.getByTestId("photos").getByRole("alert")).toHaveText("זה לא קובץ תמונה");
  // The button stays put; the message sits on its own line under the title row, full width.
  const addAfter = (await addButton.boundingBox())!;
  // Same place across the row (a button's small press-sink up or down is not layout).
  expect({ x: addAfter.x, width: addAfter.width, height: addAfter.height }).toEqual({ x: addBefore.x, width: addBefore.width, height: addBefore.height });
  const alertBox = (await page.getByTestId("photos").getByRole("alert").boundingBox())!;
  expect(alertBox.y).toBeGreaterThanOrEqual(addBefore.y + addBefore.height - 6);
  expect(alertBox.width).toBeGreaterThan(200);
  await shot(page, "project-photo-error");
  await expect(work).toHaveCount(0);

  await page.getByLabel("הוספת תמונה: בעבודה").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: png(320, 240, 200) },
    { name: "b.png", mimeType: "image/png", buffer: png(320, 240, 90) },
  ]);
  await expect(work.getByRole("img")).toHaveCount(2);
  await work.getByRole("button", { name: "פתיחת תמונה: בעבודה: תמונה 1" }).click();
  const viewerNav = page.locator(".photo-viewer-nav");
  await expect(viewerNav).toContainText("1 מתוך 2");
  await expect(viewerNav.getByRole("button", { name: "התמונה הבאה" })).toHaveText("←");
  await expect(viewerNav.getByRole("button", { name: "התמונה הקודמת" })).toHaveText("→");
  await expect(viewerNav.getByRole("button", { name: "התמונה הקודמת" })).toBeDisabled();
  await page.getByRole("button", { name: "התמונה הבאה" }).click();
  await expect(viewerNav).toContainText("2 מתוך 2");
  await expect(page.getByRole("dialog", { name: "תמונה" }).getByRole("img", { name: "בעבודה: תמונה 2" })).toBeVisible();
  await shot(page, "project-photos");
  await page.getByRole("dialog", { name: "תמונה" }).getByRole("button", { name: "סגירה" }).click();

  // Still there after a reload; delete asks first.
  await page.reload();
  await expect(work.getByRole("img")).toHaveCount(2);
  await work.getByRole("button", { name: "מחיקת תמונה 1: בעבודה" }).click();
  await work.getByRole("button", { name: "לא, להשאיר" }).click();
  await expect(work.getByRole("img")).toHaveCount(2);
  await work.getByRole("button", { name: "מחיקת תמונה 1: בעבודה" }).click();
  await work.getByRole("button", { name: "כן, למחוק" }).click();
  await expect(work.getByRole("img")).toHaveCount(1);
});

test("photos need login and the upload rejects non-JPEG", async ({ page, playwright, baseURL }) => {
  const anon = await playwright.request.newContext({ baseURL });
  expect((await anon.get("/api/photos/anything", { maxRedirects: 0 })).status()).toBe(307);

  await signIn(page);
  expect((await page.request.get("/api/photos/missing")).status()).toBe(404);
  await page.goto("/projects/new");
  await page.getByLabel("שם הפרויקט").fill(`בדיקה ${Date.now()}`);
  await page.getByRole("radio", { name: "רעיון" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);
  const id = page.url().split("/").pop()?.split("?")[0];
  const bad = await page.request.post(`/api/projects/${id}/photos`, {
    multipart: { stage: "רעיון", file: { name: "x.png", mimeType: "image/png", buffer: png(8, 8, 1) } },
  });
  expect(bad.status()).toBe(400);
  expect((await bad.json()).error).toContain("תמונות");
  const none = await page.request.post(`/api/projects/${id}/photos`, { multipart: { stage: "רעיון" } });
  expect(none.status()).toBe(400);
  const noAuth = await anon.post(`/api/projects/${id}/photos`, { multipart: { stage: "רעיון" }, maxRedirects: 0 });
  expect(noAuth.status()).toBe(307);
  await anon.dispose();
});
