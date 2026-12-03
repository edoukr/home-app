import { describe, expect, it } from "vitest";
import { e2eLoginEnabled } from "./e2e-login";

describe("e2eLoginEnabled", () => {
  it("is off by default", () => {
    expect(e2eLoginEnabled({})).toBe(false);
  });

  it("is on only with the flag", () => {
    expect(e2eLoginEnabled({ AUTH_E2E_LOGIN: "1" })).toBe(true);
    expect(e2eLoginEnabled({ AUTH_E2E_LOGIN: "true" })).toBe(false);
  });

  it("is never on in Cloud Run, even with the flag", () => {
    expect(e2eLoginEnabled({ AUTH_E2E_LOGIN: "1", K_SERVICE: "home-app" })).toBe(false);
  });
});
