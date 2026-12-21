import { describe, expect, it } from "vitest";
import { roomSettings, type SettingsRoomKey } from "./room-settings";

describe("roomSettings", () => {
  it.each<[SettingsRoomKey, string, string]>([
    ["kitchen", "הגדרות המטבח", "/settings/stores?from=%2Finventory"],
    ["office", "הגדרות המשרד", "/settings/riseup?from=%2Fexpenses"],
    ["service", "הגדרות השירות", "/chores/pause?from=%2Fchores"],
    ["smart", "הגדרות הבית החכם", "/smart-home/graphs?from=%2Fsmart-home"],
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

  it.each<[string | null | undefined, string]>([
    ["/inventory/shopping", "%2Finventory%2Fshopping"],
    ["/meals", "%2Fmeals"],
    ["/inventory", "%2Finventory"],
    [null, "%2Finventory"],
    [undefined, "%2Finventory"],
    ["https://evil.example", "%2Finventory"],
    ["//evil.example", "%2Finventory"],
  ])("kitchen sheet opened from %s comes back there", (from, encoded) => {
    for (const g of roomSettings("kitchen", from).groups) {
      for (const r of g.rows) expect(r.href.endsWith(`from=${encoded}`)).toBe(true);
    }
  });

  it("keeps the small line of a row", () => {
    expect(roomSettings("kitchen").groups[1].rows.map((r) => r.line)).toEqual(["מה כל קבלה עדכנה", "כמה מהר נגמרים הפריטים", undefined]);
    expect(roomSettings("kitchen").groups[1].rows[0].href).toBe("/inventory/receipts?from=%2Finventory");
  });
});
