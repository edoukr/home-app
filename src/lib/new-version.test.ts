import { describe, expect, it } from "vitest";
import { isNewVersionError, justUpdated, RELOAD_GAP_MS, shouldReload } from "./new-version";

const unknownAction = new Error('Server Action "40ab" was not found on the server.');
const named = Object.assign(new Error("x"), { name: "UnrecognizedActionError" });

describe("new version", () => {
  it("knows an unknown Server Action, by name or by message", () => {
    expect(isNewVersionError(unknownAction)).toBe(true);
    expect(isNewVersionError(named)).toBe(true);
    expect(isNewVersionError(new Error("fetch failed"))).toBe(false);
    expect(isNewVersionError({ message: 42 })).toBe(false);
    expect(isNewVersionError("Server Action")).toBe(false);
    expect(isNewVersionError(null)).toBe(false);
  });

  it("reloads once, not again right after", () => {
    const now = 1_000_000;
    expect(shouldReload(unknownAction, null, now)).toBe(true);
    expect(shouldReload(unknownAction, "junk", now)).toBe(true);
    expect(shouldReload(unknownAction, String(now - 1000), now)).toBe(false);
    expect(shouldReload(unknownAction, String(now - RELOAD_GAP_MS), now)).toBe(true);
    expect(shouldReload(new Error("other"), null, now)).toBe(false);
  });

  it("says updated only just after such a reload", () => {
    const now = 1_000_000;
    expect(justUpdated(String(now - 500), now)).toBe(true);
    expect(justUpdated(String(now - RELOAD_GAP_MS), now)).toBe(false);
    expect(justUpdated(null, now)).toBe(false);
    expect(justUpdated("0", now)).toBe(false);
  });
});
