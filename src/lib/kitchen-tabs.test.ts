import { describe, expect, it } from "vitest";
import { KITCHEN_TABS } from "./kitchen-tabs";

describe("kitchen tabs", () => {
  it("are מלאי then קניות, on the current URLs", () => {
    expect(KITCHEN_TABS.map((t) => [t.label, t.href])).toEqual([
      ["מלאי", "/inventory"],
      ["קניות", "/inventory/shopping"],
    ]);
  });
});
