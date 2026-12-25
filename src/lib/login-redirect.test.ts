import { describe, expect, it } from "vitest";
import { loginPath } from "./login-redirect";

describe("loginPath", () => {
  it.each([
    ["/", "", "/login"],
    ["/settings/decisions", "", "/login?next=%2Fsettings%2Fdecisions"],
    ["/settings/decisions", "?kind=design", "/login?next=%2Fsettings%2Fdecisions%3Fkind%3Ddesign"],
    ["/login", "?error=x", "/login"],
    ["/mcp/authorize", "?a=1&b=2", "/login?next=%2Fmcp%2Fauthorize%3Fa%3D1%26b%3D2"],
    ["//evil.com", "", "/login"],
    ["/a\\b", "", "/login"],
  ])("%s%s -> %s", (p, s, want) => {
    expect(loginPath(p, s)).toBe(want);
  });

  it("search defaults to empty", () => {
    expect(loginPath("/projects")).toBe("/login?next=%2Fprojects");
  });
});
