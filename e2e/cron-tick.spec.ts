import { expect, test } from "@playwright/test";

test("cron tick: no token and a fake token are refused, and the route is not a login redirect", async ({ request }) => {
  const anonymous = await request.post("/api/cron/tick", { maxRedirects: 0 });
  expect(anonymous.status()).toBe(401);
  const fake = await request.post("/api/cron/tick", {
    headers: { authorization: "Bearer not-a-google-token" },
    maxRedirects: 0,
  });
  expect(fake.status()).toBe(401);
});
