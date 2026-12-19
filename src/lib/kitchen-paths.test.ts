import { describe, expect, it, vi } from "vitest";
import { KITCHEN_PAGES, refreshKitchen } from "./kitchen-paths";

describe("refreshKitchen", () => {
  it("refreshes the home screen and the kitchen pages only", () => {
    const revalidate = vi.fn();
    refreshKitchen(revalidate);
    expect(revalidate).toHaveBeenCalledTimes(KITCHEN_PAGES.length);
    expect(revalidate).toHaveBeenCalledWith("/");
    expect(revalidate).toHaveBeenCalledWith("/inventory/shopping");
    expect(revalidate).toHaveBeenCalledWith("/inventory/[id]", "page");
    expect(revalidate).toHaveBeenCalledWith("/meals/[id]", "page");
    const paths = revalidate.mock.calls.map((c) => c[0] as string);
    expect(paths.every((p) => p === "/" || p.startsWith("/inventory") || p.startsWith("/meals"))).toBe(true);
    expect(revalidate).not.toHaveBeenCalledWith("/", "layout");
  });
});
