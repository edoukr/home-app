import { describe, expect, it } from "vitest";
import { roomSettings, type SettingsRoomKey } from "./room-settings";

describe("roomSettings", () => {
  it.each<[SettingsRoomKey, string, string]>([
    ["kitchen", "הגדרות המטבח", "/settings/stores?from=%2Finventory"],
    ["office", "הגדרות המשרד", "/settings/riseup?from=%2Fexpenses"],
    ["service", "הגדרות השירות", "/chores/pause?from=%2Fchores"],
    ["smart", "הגדרות הבית החכם", "/media?from=%2Fsmart-home"],
  ])("%s: titled sheet, framed groups, every row leads back to the room", (room, title, firstHref) => {
    const sheet = roomSettings(room);
    expect(sheet.title).toBe(title);
    expect(sheet.groups.length).toBeGreaterThan(0);
    for (const g of sheet.groups) {
      expect(g.title).not.toBe("");
      expect(g.rows.length).toBeGreaterThan(0);
      for (const r of g.rows) expect(r.href).toContain("from=");
    }
    expect(sheet.groups[0].rows[0].href).toBe(firstHref);
  });

  it("office: the bank inbox row needs RiseUp; without it the empty group goes too", () => {
    const hrefs = (riseup?: boolean) =>
      roomSettings("office", { riseup }).groups.flatMap((g) => g.rows.map((r) => r.href));
    expect(hrefs()).toContain("/expenses/inbox?from=%2Fexpenses");
    expect(hrefs(true)).toContain("/expenses/inbox?from=%2Fexpenses");
    expect(hrefs(false).some((h) => h.startsWith("/expenses/inbox"))).toBe(false);
    expect(roomSettings("office", { riseup: false }).groups.map((g) => g.title)).toEqual(["חיבורים"]);
  });

  it("keeps the small line of a row", () => {
    expect(roomSettings("kitchen").groups[1].rows[0].line).toBe("כמה מהר נגמרים הפריטים");
  });
});
