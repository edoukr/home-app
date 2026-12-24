import { describe, expect, it } from "vitest";
import { afterSave, backLabel, backTarget, cameFromOutside, parseStack, popPath, previousPath, pushPath, safeFrom, saveExit, restoredText, savedText, screenLabel, withFrom, withSaved } from "./nav";

describe("safeFrom", () => {
  it("accepts same-origin paths", () => {
    expect(safeFrom("/settings")).toBe("/settings");
    expect(safeFrom("/projects/abc?x=1")).toBe("/projects/abc?x=1");
    expect(safeFrom("/")).toBe("/");
  });
  it("takes the first of a repeated param", () => {
    expect(safeFrom(["/expenses", "https://x"])).toBe("/expenses");
  });
  it.each([
    "//evil.com",
    "https://x",
    "http://x/y",
    "javascript:alert(1)",
    "evil.com",
    "",
    "/\\evil.com",
    "/a\nb",
    "/a\u0000b",
    "/" + "a".repeat(200),
  ])("rejects %j", (v) => {
    expect(safeFrom(v)).toBeNull();
  });
  it("rejects non-strings", () => {
    expect(safeFrom(undefined)).toBeNull();
    expect(safeFrom(5)).toBeNull();
    expect(safeFrom([])).toBeNull();
  });
});

describe("afterSave", () => {
  it("uses from when safe, else the default", () => {
    expect(afterSave("/settings", "/expenses")).toBe("/settings");
    expect(afterSave("//evil.com", "/expenses")).toBe("/expenses");
    expect(afterSave(null, "/expenses")).toBe("/expenses");
  });
});

describe("withFrom", () => {
  it("adds an encoded from", () => {
    expect(withFrom("/expenses/budgets", "/settings")).toBe("/expenses/budgets?from=%2Fsettings");
    expect(withFrom("/a?x=1", "/b")).toBe("/a?x=1&from=%2Fb");
  });
  it("leaves the link alone for an unsafe from", () => {
    expect(withFrom("/a", "//evil.com")).toBe("/a");
  });
});

describe("withSaved", () => {
  it.each([
    ["/chores/all", "/chores/all?saved=c1"],
    ["/chores", "/chores?saved=c1"],
    ["/chores?day=2026-12-01", "/chores?day=2026-12-01&saved=c1"],
    ["/projects", "/projects"],
    ["/chores/new", "/chores/new"],
  ])("%s", (to, expected) => {
    expect(withSaved(to, "c1")).toBe(expected);
  });
  it("encodes the id", () => {
    expect(withSaved("/chores", "a b")).toBe("/chores?saved=a%20b");
  });
});

describe("savedText", () => {
  it("names the chore", () => {
    expect(savedText("השקיית עציצים")).toBe("השקיית עציצים נשמרה");
  });
});

describe("restoredText", () => {
  it("says the day is back", () => {
    expect(restoredText("יום הזמנת סופר")).toBe("יום הזמנת סופר חזר");
  });
});

describe("labels", () => {
  it("names known screens", () => {
    expect(screenLabel("/settings")).toBe("ניהול");
    expect(screenLabel("/inventory?x=1")).toBe("מטבח");
    expect(screenLabel("/inventory/shopping")).toBe("מטבח · קניות");
    expect(screenLabel("/expenses")).toBe("משרד");
    expect(screenLabel("/projects")).toBe("פרויקטים");
    expect(screenLabel("/smart-home")).toBe("בית חכם");
    expect(screenLabel("/chores")).toBe("היום");
    expect(screenLabel("/projects/p1")).toBe("פרויקט");
    expect(screenLabel("/meals")).toBe("מטבח · ארוחות");
    expect(screenLabel("/meals/m1")).toBe("ארוחה");
    expect(screenLabel("/nope")).toBeNull();
  });
  it("names the new-item forms and every ניהול screen", () => {
    expect(screenLabel("/projects/new")).toBe("פרויקט חדש");
    expect(screenLabel("/meals/new")).toBe("ארוחה חדשה");
    expect(screenLabel("/house-book")).toBe("ספר הבית");
    expect(screenLabel("/house-book/new")).toBe("פריט חדש");
    expect(screenLabel("/settings/shopping")).toBe("רשימת קניות");
    expect(screenLabel("/settings/monitoring")).toBe("ניטור");
    expect(screenLabel("/expenses/trends")).toBe("מגמות");
  });
  it.each([
    ["/settings/items/abc", "היסטוריית הפריט"],
    ["/settings/items/abc?from=%2Finventory", "היסטוריית הפריט"],
    ["/settings/decisions", "החלטות"],
    ["/privacy", "פרטיות"],
    ["/expenses/bills", "חשבונות"],
    ["/inventory/new", "פריט חדש"],
    ["/settings/stores/new", "מקום קנייה חדש"],
    ["/settings/stores/s1", "מקום קנייה"],
  ])("names %s", (path, name) => {
    expect(screenLabel(path)).toBe(name);
    expect(backLabel(path, "/inventory")).toBe(`→ ${name}`);
  });
  it("falls back to the default parent's name", () => {
    expect(backLabel("/nope", "/chores")).toBe("→ היום");
    expect(backLabel(null, "/chores/all")).toBe("→ כל המטלות");
    expect(backLabel("/settings", "/chores")).toBe("→ ניהול");
    expect(backLabel("/nope", "/nope2")).toBe("→ חזרה");
  });
  it("pops the current page off the stack", () => {
    expect(popPath(["/a", "/b", "/c"])).toEqual(["/a", "/b"]);
    expect(popPath([])).toEqual([]);
  });
  it("builds the back text", () => {
    expect(backLabel("/settings")).toBe("→ ניהול");
    expect(backLabel("/nope")).toBe("→ חזרה");
    expect(backLabel(null)).toBe("→ חזרה");
    expect(backLabel(undefined)).toBe("→ חזרה");
  });
});

describe("stack", () => {
  it("pushes new pages", () => {
    expect(pushPath([], "/")).toEqual(["/"]);
    expect(pushPath(["/"], "/settings")).toEqual(["/", "/settings"]);
  });
  it("ignores the same page", () => {
    expect(pushPath(["/", "/a"], "/a")).toEqual(["/", "/a"]);
  });
  it("pops when going back", () => {
    expect(pushPath(["/", "/a", "/b"], "/a")).toEqual(["/", "/a"]);
  });
  it("drops a 'new' form when leaving it for another page (save with replace)", () => {
    expect(pushPath(["/meals", "/meals/new"], "/meals/abc")).toEqual(["/meals", "/meals/abc"]);
    expect(pushPath(["/projects", "/projects/new?from=%2F"], "/projects/x")).toEqual(["/projects", "/projects/x"]);
    expect(pushPath(["/meals", "/meals/new"], "/meals")).toEqual(["/meals"]);
    expect(pushPath(["/projects", "/projects/new"], "/chores/new")).toEqual(["/projects", "/projects/new", "/chores/new"]);
    expect(pushPath(["/meals", "/meals/new"], "/meals/new")).toEqual(["/meals", "/meals/new"]);
  });
  it("drops the pause form once it redirects to היום, so opening it again goes back to היום", () => {
    const after = pushPath(["/chores/all", "/chores/pause"], "/chores");
    expect(after).toEqual(["/chores/all", "/chores"]);
    const again = pushPath(after, "/chores/pause");
    expect(again).toEqual(["/chores/all", "/chores", "/chores/pause"]);
    expect(previousPath(again)).toBe("/chores");
    expect(pushPath(["/chores", "/chores/pause"], "/chores")).toEqual(["/chores"]);
    expect(pushPath(["/chores/all", "/chores/pause"], "/expenses")).toEqual(["/chores/all", "/chores/pause", "/expenses"]);
  });
  it("is capped", () => {
    let s: string[] = [];
    for (let i = 0; i < 40; i++) s = pushPath(s, `/p${i}`);
    expect(s).toHaveLength(30);
    expect(s[29]).toBe("/p39");
  });
  it("finds the previous page", () => {
    expect(previousPath([])).toBeNull();
    expect(previousPath(["/a"])).toBeNull();
    expect(previousPath(["/a", "/b"])).toBe("/a");
  });
  it("parses stored stacks safely", () => {
    expect(parseStack(null)).toEqual([]);
    expect(parseStack("nope")).toEqual([]);
    expect(parseStack("[1]")).toEqual([]);
    expect(parseStack("5")).toEqual([]);
    expect(parseStack(JSON.stringify(["/a", "//x", 3, "/b"]))).toEqual(["/a", "/b"]);
    expect(parseStack(JSON.stringify(Array.from({ length: 40 }, (_, i) => `/p${i}`)))).toHaveLength(30);
  });
});

describe("backTarget", () => {
  it("uses history when from is the previous page", () => {
    expect(backTarget("/inventory/shopping", "/inventory", "/inventory", "/inventory")).toEqual({ href: "/inventory", useHistory: true });
    expect(backTarget("/x", "/a?tab=1", "/a", "/")).toEqual({ href: "/a?tab=1", useHistory: true });
  });
  it("links to from when it is not the previous page", () => {
    expect(backTarget("/inventory/shopping", "/", "/inventory", "/inventory")).toEqual({ href: "/", useHistory: false });
    expect(backTarget("/inventory/shopping", "/", null, "/inventory")).toEqual({ href: "/", useHistory: false });
  });
  it("goes back to the previous page without from", () => {
    expect(backTarget("/settings/stores", null, "/settings", "/settings")).toEqual({ href: "/settings", useHistory: true });
  });
  it("never goes back into its own subtree", () => {
    expect(backTarget("/inventory", null, "/inventory/shopping", "/")).toEqual({ href: "/", useHistory: false });
    expect(backTarget("/inventory", "/", "/inventory/shopping", "/")).toEqual({ href: "/", useHistory: false });
    expect(backTarget("/", null, "/inventory", "/")).toEqual({ href: "/", useHistory: false });
  });
  it("never uses history when told it can't be trusted", () => {
    expect(backTarget("/settings/gmail", null, "/settings/syncs", "/settings", true)).toEqual({ href: "/settings/syncs", useHistory: false });
    expect(backTarget("/x", "/a", "/a", "/", true)).toEqual({ href: "/a", useHistory: false });
  });
  it("falls back to the default", () => {
    expect(backTarget("/expenses/budgets", undefined, null, "/expenses")).toEqual({ href: "/expenses", useHistory: false });
  });
});

describe("saveExit", () => {
  it("goes back when the target is the page before the form", () => {
    expect(saveExit("/inventory/a", "/inventory", "/inventory")).toBe("back");
    expect(saveExit("/meals/m/edit", "/meals/m", "/meals/m?x=1")).toBe("back");
  });
  it("replaces when the target is not the previous page", () => {
    expect(saveExit("/inventory/a", "/inventory", "/")).toBe("replace");
    expect(saveExit("/inventory/a", "/inventory", null)).toBe("replace");
  });
});

describe("cameFromOutside", () => {
  const origin = "https://home.example.com";
  it.each([
    ["", true],
    ["https://other.example.org/page", true],
    ["https://accounts.google.com/", true],
    ["not a url", true],
    ["https://home.example.com.evil.org/", true],
    ["http://home.example.com/", true],
    ["https://home.example.com/expenses", false],
    ["https://home.example.com/", false],
  ])("referrer %j -> %s", (referrer, expected) => {
    expect(cameFromOutside(referrer, origin)).toBe(expected);
  });
});
