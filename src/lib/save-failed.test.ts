import { describe, expect, it } from "vitest";
import { attempt, saveFailedText } from "./save-failed";

describe("saveFailedText", () => {
  it("names the tap that was lost", () => {
    expect(saveFailedText("קפה")).toBe("לא נשמר: קפה · אין חיבור");
  });
});

describe("attempt", () => {
  it("returns the value", async () => {
    expect(await attempt(async () => 5)).toEqual({ ok: true, value: 5 });
  });
  it("turns a thrown error into ok: false", async () => {
    expect(
      await attempt(async () => {
        throw new Error("internetdisconnected");
      }),
    ).toEqual({ ok: false });
  });
});
