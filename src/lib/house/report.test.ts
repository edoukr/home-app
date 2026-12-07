import { describe, expect, it } from "vitest";
import type { House } from "./model.ts";
import { recommend, roomSignals } from "./recommend.ts";
import { buildReport } from "./report.ts";
import { SAMPLE_HOUSE } from "./sample-house.ts";
import { fitModel, heatMap } from "./signal.ts";

describe("buildReport", () => {
  it("lists rooms, weak spots and both kinds of recommendation", () => {
    const h: House = structuredClone(SAMPLE_HOUSE);
    h.devices = h.devices.filter((d) => d.id !== "extender");
    const m = fitModel(h);
    const heat = heatMap(h, m, { cell: 0.5 });
    const rooms = roomSignals(h, heat);
    const recs = recommend(h, m, heat);
    const md = buildReport(h, m, rooms, recs);
    expect(md).toContain("# קליטת Wi-Fi: Sample apartment");
    expect(md).toContain("| ממ\"ד |");
    expect(md).toContain("קירות בטון מזוין");
    expect(md).toContain("נקודת גישה קווית בממ\"ד");
    expect(md).toContain("יחידת Mesh ב");
    expect(md).toContain(`${h.samples.length} מדידות`);
  });

  it("says when nothing is weak and nothing is needed", () => {
    const m = fitModel(SAMPLE_HOUSE);
    const rooms = [{ room: "living", name: "סלון", median: -50, min: -55, weakShare: 0, level: "excellent" as const }];
    const md = buildReport(SAMPLE_HOUSE, m, rooms, []);
    expect(md).toContain("אין. כל החדרים מעל היעד.");
    expect(md).toContain("אין צורך בנקודת גישה נוספת.");
  });

  it("explains a weak room that is not concrete", () => {
    const m = fitModel(SAMPLE_HOUSE);
    const rooms = [{ room: "bedroom", name: "חדר שינה", median: -72, min: -80, weakShare: 0.8, level: "fair" as const }];
    const md = buildReport(SAMPLE_HOUSE, m, rooms, []);
    expect(md).toContain("**חדר שינה**");
    expect(md).not.toContain("בטון");
  });
});
