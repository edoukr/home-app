import { describe, expect, it } from "vitest";
import { otherStores } from "./store-options";

const stores = [{ id: "a", name: "הום סנטר" }, { id: "b", name: "ACE" }];

describe("otherStores", () => {
  it.each([
    ["no default keeps all", "", ["a", "b"]],
    ["default is left out", "הום סנטר", ["b"]],
    ["unknown default keeps all", "אחר", ["a", "b"]],
  ])("%s", (_n, def, ids) => {
    expect(otherStores(stores, def).map((s) => s.id)).toEqual(ids);
  });
  it("defaults to no default store", () => {
    expect(otherStores(stores)).toHaveLength(2);
  });
});
