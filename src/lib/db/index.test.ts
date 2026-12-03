import { afterEach, describe, expect, it } from "vitest";
import { getDb, resetDb, selectBackend } from "./index";

describe("db selection", () => {
  afterEach(() => resetDb());

  it("memory only when DATA_BACKEND=memory", () => {
    expect(selectBackend({ DATA_BACKEND: "memory" })).toBe("memory");
    expect(selectBackend({})).toBe("firestore");
  });

  it("getDb returns one shared instance", () => {
    const a = getDb({ DATA_BACKEND: "memory" });
    expect(getDb({ DATA_BACKEND: "memory" })).toBe(a);
  });

  it("creates a Firestore db without connecting", () => {
    expect(getDb({}).repo("x")).toBeDefined();
  });
});
