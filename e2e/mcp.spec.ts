import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const CALLBACK = "https://claude.ai/api/mcp/auth_callback";

function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

test("MCP endpoint needs a token and points to sign-in", async ({ request }) => {
  const res = await request.post("/api/mcp", { data: { jsonrpc: "2.0", id: 1, method: "ping" } });
  expect(res.status()).toBe(401);
  expect(res.headers()["www-authenticate"]).toContain("/.well-known/oauth-protected-resource");
  const meta = await (await request.get("/.well-known/oauth-protected-resource")).json();
  expect(meta.resource).toMatch(/\/api\/mcp$/);
  const server = await (await request.get("/.well-known/oauth-authorization-server")).json();
  expect(server.authorization_endpoint).toMatch(/\/mcp\/authorize$/);
  expect((await request.post("/api/mcp/oauth/register", { data: { redirect_uris: ["https://evil.example/cb"] } })).status()).toBe(400);
});

test("Claude connects after the person approves", async ({ page }) => {
  const reg = await page.request.post("/api/mcp/oauth/register", { data: { redirect_uris: [CALLBACK], client_name: "Claude" } });
  expect(reg.status()).toBe(201);
  const { client_id } = await reg.json();
  const { verifier, challenge } = pkce();
  const query = new URLSearchParams({ client_id, redirect_uri: CALLBACK, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "st1" });

  // Signed out: the login page keeps the way back.
  await page.context().clearCookies();
  await page.goto(`/mcp/authorize?${query}`);
  await expect(page).toHaveURL(/\/login\?next=%2Fmcp%2Fauthorize/);

  await signIn(page);
  await page.route("https://claude.ai/**", (route) => route.fulfill({ status: 200, body: "ok" }));
  await page.goto(`/mcp/authorize?${query}`);
  await expect(page.getByRole("heading", { name: "חיבור Claude" })).toBeVisible();
  const sent = page.waitForRequest((r) => r.url().startsWith(CALLBACK));
  await page.getByRole("button", { name: "לאשר" }).click();
  const back = new URL((await sent).url());
  expect(back.searchParams.get("state")).toBe("st1");
  const code = back.searchParams.get("code")!;

  const tokenRes = await page.request.post("/api/mcp/oauth/token", {
    form: { grant_type: "authorization_code", code, redirect_uri: CALLBACK, client_id, code_verifier: verifier },
  });
  expect(tokenRes.status()).toBe(200);
  const { access_token } = await tokenRes.json();

  const headers = { Authorization: `Bearer ${access_token}` };
  const init = await (await page.request.post("/api/mcp", { headers, data: { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } } })).json();
  expect(init.result.serverInfo.name).toBe("home-app");
  const list = await (await page.request.post("/api/mcp", { headers, data: { jsonrpc: "2.0", id: 2, method: "tools/list" } })).json();
  expect(Array.isArray(list.result.tools)).toBe(true);
});

test("a bad request shows an error and goes nowhere", async ({ page }) => {
  await signIn(page);
  const res = await page.goto("/mcp/authorize?client_id=nope");
  expect(res?.headers()["x-frame-options"]).toBe("DENY");
  expect(res?.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  await expect(page.getByRole("alert").filter({ hasText: "Claude" })).toBeVisible();
  await expect(page.getByRole("button", { name: "לאשר" })).toHaveCount(0);
});
