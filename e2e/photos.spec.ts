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
  await page.getByRole("radio", { name: "בעבודה" }).check();
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/projects\/[^/]+$/);

  // Only the current and earlier stages take photos.
  const idea = page.getByTestId("photos-רעיון");
  const work = page.getByTestId("photos-בעבודה");
  await expect(idea).toBeVisible();
  await expect(work).toBeVisible();
  await expect(page.getByTestId("photos-הושלם")).toHaveCount(0);

  await idea.getByLabel("הוספת תמונה: רעיון").setInputFiles({ name: "big.png", mimeType: "image/png", buffer: png(2400, 1200, 40) });
  const first = idea.getByRole("img", { name: "רעיון: תמונה 1" });
  await expect(first).toBeVisible();
  // Resized on the phone: JPEG, long side at most 1600.
  const src = (await first.getAttribute("src")) as string;
  const meta = await page.evaluate(async (url) => {
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob);
    return { type: blob.type, width: bmp.width, height: bmp.height };
  }, src);
  expect(meta).toEqual({ type: "image/jpeg", width: 1600, height: 800 });

  await work.getByLabel("הוספת תמונה: בעבודה").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: png(320, 240, 200) },
    { name: "b.png", mimeType: "image/png", buffer: png(320, 240, 90) },
  ]);
  await expect(work.getByRole("img")).toHaveCount(2);
  await idea.scrollIntoViewIfNeeded();
  await shot(page, "project-photos");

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
