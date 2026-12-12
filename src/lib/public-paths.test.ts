import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-paths";

describe("isPublicPath", () => {
  it.each(["/login", "/privacy", "/api/auth/signin", "/api/health", "/api/riseup/sync", "/api/sync", "/api/telegram", "/api/cron/tick", "/api/media/bridge/pending", "/api/media/bridge/report"])("%s is public", (p) => {
    expect(isPublicPath(p)).toBe(true);
  });

  it.each(["/", "/expenses", "/loginx", "/api/other", "/api/riseup", "/api/gmail/callback", "/api/gmail/connect", "/api/media", "/media", "/api/media/bridgex"])("%s is private", (p) => {
    expect(isPublicPath(p)).toBe(false);
  });
});
