import { describe, expect, it } from "vitest";
import { appOrigin } from "./app-origin";

describe("appOrigin", () => {
  it("uses AUTH_URL origin when set", () => {
    expect(appOrigin("http://0.0.0.0:8080", { AUTH_URL: "https://home.example.com/api/auth" })).toBe(
      "https://home.example.com",
    );
  });

  it("falls back when AUTH_URL is not set", () => {
    expect(appOrigin("http://localhost:3000", {})).toBe("http://localhost:3000");
  });
});
