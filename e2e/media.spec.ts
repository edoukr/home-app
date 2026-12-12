import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { shot, signIn, uid } from "./helpers";

const FAKE = "http://localhost:3101";
const BRIDGE = { authorization: "Bearer e2e-bridge-token" };

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

async function search(page: Page, q: string) {
  await page.goto("/media");
  await page.getByRole("searchbox", { name: "איזה סרט או סדרה?" }).fill(q);
  await page.getByRole("button", { name: "חיפוש", exact: true }).click();
  await expect(page).toHaveURL(/q=/);
}

const result = (page: Page, title: string) => page.getByTestId("result").filter({ hasText: title });
const request = (page: Page, title: string) => page.getByTestId("request").filter({ hasText: title });

async function pending(api: APIRequestContext) {
  const res = await api.get("/api/media/bridge/pending", { headers: BRIDGE });
  expect(res.status()).toBe(200);
  return (await res.json()).requests as { id: string; type: string; tvdbId: number | null; title: string }[];
}

async function report(api: APIRequestContext, body: unknown) {
  return api.post("/api/media/bridge/report", { headers: BRIDGE, data: body });
}

test("search, request, then follow it until it is ready", async ({ page, request: api }) => {
  const q = `סרט${uid()}`;
  await search(page, q);

  // Hebrew title when TMDB has one, the original title when it has not.
  const movie = result(page, `${q} הסרט`);
  const show = result(page, `${q} The Show`);
  await expect(movie).toContainText("סרט · 2019");
  await expect(show).toContainText("סדרה · 2021");
  await expect(page.getByTestId("result").filter({ hasText: "Person" })).toHaveCount(0);
  // TMDB was asked in Hebrew, with the token in a header.
  const seen = await (await api.get(`${FAKE}/__tmdb/seen`)).json();
  expect(seen).toMatchObject({ auth: "Bearer e2e-tmdb", query: q, language: "he-IL" });
  expect(seen.url).not.toContain("e2e-tmdb");

  await movie.getByRole("button", { name: "לבקש" }).click();
  await expect(result(page, `${q} הסרט`)).toContainText("ביקשתם");
  await expect(result(page, `${q} הסרט`).getByRole("button")).toHaveCount(0);

  await show.getByRole("button", { name: "לבקש" }).click();
  await expect(result(page, `${q} The Show`)).toContainText("ביקשתם");

  // The list: newest first, "when" in our words, waiting for the PC.
  await expect(request(page, `${q} הסרט`)).toContainText("ממתין למחשב בבית");
  await expect(request(page, `${q} הסרט`)).toContainText("היום");
  await expect(request(page, `${q} The Show`)).toContainText("סדרה");
  // No names on the list (PRODUCT.md rule 4).
  await expect(request(page, `${q} הסרט`)).not.toContainText("e2e");

  // The same title again: still one row.
  await page.goto(`/media?q=${encodeURIComponent(q)}`);
  await expect(request(page, `${q} הסרט`)).toHaveCount(1);

  // The bridge takes both. The series carries its TVDB id.
  const mine = (await pending(api)).filter((r) => r.title.startsWith(q));
  expect(mine).toHaveLength(2);
  const movieReq = mine.find((r) => r.type === "movie")!;
  const showReq = mine.find((r) => r.type === "series")!;
  expect(movieReq.tvdbId).toBeNull();
  expect(showReq.tvdbId).toBeGreaterThan(100000);

  expect((await report(api, { updates: [{ id: movieReq.id, status: "sent" }, { id: showReq.id, status: "sent" }] })).status()).toBe(200);
  expect((await pending(api)).filter((r) => r.title.startsWith(q))).toHaveLength(0);
  await page.reload();
  await expect(request(page, `${q} הסרט`)).toContainText("מחפש");

  await report(api, { updates: [{ id: movieReq.id, status: "downloading", progress: 45 }] });
  await page.reload();
  await expect(request(page, `${q} הסרט`)).toContainText("יורד · 45%");

  await report(api, {
    updates: [
      { id: movieReq.id, status: "ready" },
      { id: showReq.id, status: "ready", episodes: 8 },
    ],
  });
  await page.reload();
  await expect(request(page, `${q} הסרט`)).toContainText("מוכן לצפייה");
  await expect(request(page, `${q} The Show`)).toContainText("מוכן · 8 פרקים");
  await shot(page, "media-requests");
});

test("a title the library already has says so", async ({ page, request: api }) => {
  const q = `ספרייה${uid()}`;
  await search(page, q);
  const href = new URL(page.url());
  // The fake gives the movie the same id for the same words: put it into the library.
  const id = await page.evaluate(() => (document.querySelector('[data-testid="result"] input[name="tmdbId"]') as HTMLInputElement).value);
  const res = await report(api, { updates: [], library: { movieTmdbIds: [Number(id)], seriesTvdbIds: [] } });
  expect(res.status()).toBe(200);
  await page.goto(href.pathname + href.search);
  await expect(result(page, `${q} הסרט`)).toContainText("כבר יש");
  await expect(result(page, `${q} הסרט`).getByRole("button")).toHaveCount(0);
  // Put the library back, so another spec sees nothing odd.
  await report(api, { updates: [], library: { movieTmdbIds: [], seriesTvdbIds: [] } });
});

test("a failed request shows the bridge's message", async ({ page, request: api }) => {
  const q = `נכשל${uid()}`;
  await search(page, q);
  await result(page, `${q} הסרט`).getByRole("button", { name: "לבקש" }).click();
  await expect(request(page, `${q} הסרט`)).toBeVisible();
  const mine = (await pending(api)).find((r) => r.title.startsWith(q))!;
  await report(api, { updates: [{ id: mine.id, status: "failed", message: "לא נמצא בשום אינדקס" }] });
  await page.reload();
  await expect(request(page, `${q} הסרט`)).toContainText("לא הצליח · לא נמצא בשום אינדקס");
  // A finished request cannot go back: this one is failed, "pending" is not even a valid report.
  expect((await report(api, { updates: [{ id: mine.id, status: "pending" }] })).status()).toBe(400);
});

test("the bridge API lists active requests until they are ready", async ({ page, request: api }) => {
  const q = `פעיל${uid()}`;
  await search(page, q);
  await result(page, `${q} הסרט`).getByRole("button", { name: "לבקש" }).click();
  await expect(request(page, `${q} הסרט`)).toBeVisible();
  const active = async () => {
    const res = await api.get("/api/media/bridge/pending", { headers: BRIDGE });
    return ((await res.json()).active ?? []) as { id: string; type: string; tmdbId: number; tvdbId: number | null }[];
  };
  const mine = (await pending(api)).find((r) => r.title.startsWith(q))!;
  expect((await active()).some((r) => r.id === mine.id)).toBe(false);
  await report(api, { updates: [{ id: mine.id, status: "downloading", progress: 30 }] });
  const row = (await active()).find((r) => r.id === mine.id);
  expect(row).toMatchObject({ type: "movie", tvdbId: null });
  expect(typeof row!.tmdbId).toBe("number");
  await report(api, { updates: [{ id: mine.id, status: "ready" }] });
  expect((await active()).some((r) => r.id === mine.id)).toBe(false);
});

test("the bridge API refuses a wrong or missing token", async ({ request: api }) => {
  const wrong: Record<string, string>[] = [{},{ authorization: "Bearer wrong" }, { authorization: "Bearer " }, { authorization: "e2e-bridge-token" }];
  for (const headers of wrong) {
    expect((await api.get("/api/media/bridge/pending", { headers })).status()).toBe(401);
    expect((await api.post("/api/media/bridge/report", { headers, data: { updates: [] } })).status()).toBe(401);
  }
  // A bad body with the right token is a 400, not a 500.
  expect((await api.post("/api/media/bridge/report", { headers: BRIDGE, data: { updates: "x" } })).status()).toBe(400);
  expect((await api.post("/api/media/bridge/report", { headers: BRIDGE, data: "not json" })).status()).toBe(400);
});

test("the page needs a login, the bridge API does not", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: "http://localhost:3100" });
  const page = await context.newPage();
  await page.goto("/media");
  await expect(page).toHaveURL(/\/login/);
  await context.close();
});

test("a silent bridge shows one line with when it was last seen", async ({ page, request: api }) => {
  expect((await pending(api)).length).toBeGreaterThanOrEqual(0); // the bridge just called
  await page.goto("/media");
  await expect(page.getByTestId("bridge-offline")).toHaveCount(0);
  await page.goto(`/media?now=${Date.now() + 20 * 60_000}`);
  await expect(page.getByTestId("bridge-offline")).toContainText(/^המחשב בבית לא מחובר \(נראה לאחרונה ב-\d{2}:\d{2}\)$/);
  await shot(page, "media-offline");
});

test("the smart home page links to it", async ({ page }) => {
  await page.goto("/smart-home");
  await page.getByRole("button", { name: "הגדרות בית חכם" }).click();
  await page.getByRole("link", { name: "סרטים וסדרות" }).click();
  await expect(page.getByRole("heading", { name: "סרטים וסדרות", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: /בית חכם/ }).first().click();
  await expect(page).toHaveURL(/\/smart-home/);
});
