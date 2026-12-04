import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-paths";

describe("isPublicPath", () => {
  it.each(["/login", "/api/auth/signin", "/api/health", "/api/riseup/sync", "/api/mail/ingest", "/api/mail/senders"])("%s is public", (p) => {
    expect(isPublicPath(p)).toBe(true);
  });

  it.each(["/", "/expenses", "/loginx", "/api/other", "/api/riseup", "/api/mail"])("%s is private", (p) => {
    expect(isPublicPath(p)).toBe(false);
  });
});
