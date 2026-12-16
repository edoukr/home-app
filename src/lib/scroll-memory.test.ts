import { describe, expect, it } from "vitest";
import { rememberScroll, requestRestore, takeRestore } from "./scroll-memory";

function fakeStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("scroll memory", () => {
  it("restores the remembered scroll once, after a request", () => {
    const s = fakeStore();
    rememberScroll(s, "/inventory", 1243.4);
    requestRestore(s, "/inventory");
    expect(takeRestore(s, "/inventory")).toBe(1243);
    expect(takeRestore(s, "/inventory")).toBe(0);
  });
  it("does nothing without a request", () => {
    const s = fakeStore();
    rememberScroll(s, "/inventory", 500);
    expect(takeRestore(s, "/inventory")).toBe(0);
  });
  it("ignores another page's scroll and a negative one", () => {
    const s = fakeStore();
    rememberScroll(s, "/meals", 500);
    requestRestore(s, "/inventory");
    expect(takeRestore(s, "/inventory")).toBe(0);
    rememberScroll(s, "/inventory", -5);
    requestRestore(s, "/inventory");
    expect(takeRestore(s, "/inventory")).toBe(0);
  });
  it("gives 0 when nothing was remembered", () => {
    const s = fakeStore();
    requestRestore(s, "/inventory");
    expect(takeRestore(s, "/inventory")).toBe(0);
  });
  it("survives broken stored data and a request for another path", () => {
    const s = fakeStore();
    s.setItem("scroll-memory", "{oops");
    requestRestore(s, "/inventory");
    expect(takeRestore(s, "/inventory")).toBe(0);
    requestRestore(s, "/meals");
    expect(takeRestore(s, "/inventory")).toBe(0);
  });
});
