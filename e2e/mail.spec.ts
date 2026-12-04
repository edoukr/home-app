import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const KEY = { "x-ingest-key": "e2e-ingest-key" };

test("Gmail: the ingest routes need the key, drop unknown senders and dedupe", async ({ page, request }) => {
  expect((await request.get("/api/mail/senders")).status()).toBe(401);
  expect((await request.post("/api/mail/ingest", { data: {} })).status()).toBe(401);
  expect((await request.post("/api/mail/ingest", { data: {}, headers: { "x-ingest-key": "wrong" } })).status()).toBe(401);

  await signIn(page);
  const sender = `orders${Date.now()}@shop-e2e.com`;
  await page.goto("/settings/stores/new");
  await page.getByLabel("שם", { exact: true }).fill(`חישוק ${Date.now()}`);
  await page.getByLabel("שולחי חשבוניות במייל (לא חובה)").fill(sender);
  await page.getByRole("button", { name: "שמירה" }).click();
  await expect(page).toHaveURL(/\/settings\/stores$/);

  const senders = await request.get("/api/mail/senders", { headers: KEY });
  expect(senders.status()).toBe(200);
  expect((await senders.json()).senders).toContain(sender);

  const mail = { gmailId: "g1", messageId: `<${Date.now()}@mail.x>`, account: "me", from: `Shop <${sender}>`, subject: "הזמנה", date: new Date().toISOString(), body: "חלב x2" };
  const post = async (data: object) => (await (await request.post("/api/mail/ingest", { data, headers: KEY })).json()).result;
  expect(await post(mail)).toBe("saved");
  expect(await post({ ...mail, gmailId: "g2", account: "you" })).toBe("duplicate");
  expect(await post({ ...mail, from: "x@evil.com" })).toBe("ignored");
  const bad = await request.post("/api/mail/ingest", { data: { nope: 1 }, headers: KEY });
  expect(bad.status()).toBe(400);
});
