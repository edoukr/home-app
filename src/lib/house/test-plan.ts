import type { House } from "./model.ts";

/**
 * A made-up 8 x 6 m flat for tests and e2e. Room ids are the smart-home room keys.
 * Not a real home: the real plan is loaded at runtime from private storage.
 */
export const TEST_PLAN: House = {
  version: 1,
  name: "Test flat",
  ceiling: 2.6,
  rooms: [
    { id: "living", name: "סלון", kind: "room", polygon: [[0, 0], [5, 0], [5, 4], [0, 4]] },
    { id: "kitchen", name: "מטבח", kind: "kitchen", polygon: [[5, 0], [8, 0], [8, 4], [5, 4]] },
    { id: "bedroom", name: "חדר שינה", kind: "room", polygon: [[0, 4], [4, 4], [4, 6], [0, 6]] },
    { id: "office", name: "משרד", kind: "room", polygon: [[4, 4], [8, 4], [8, 6], [4, 6]] },
  ],
  walls: [
    { id: "s", a: [0, 0], b: [8, 0], material: "exterior" },
    { id: "e", a: [8, 0], b: [8, 6], material: "exterior" },
    { id: "n", a: [8, 6], b: [0, 6], material: "exterior" },
    { id: "w", a: [0, 6], b: [0, 0], material: "exterior" },
    { id: "living-kitchen", a: [5, 0], b: [5, 4], material: "block" },
    { id: "mid", a: [0, 4], b: [8, 4], material: "block" },
    { id: "bed-office", a: [4, 4], b: [4, 6], material: "drywall" },
  ],
  openings: [
    { id: "d1", wall: "living-kitchen", kind: "door", at: 2, width: 1 },
    { id: "d2", wall: "mid", kind: "door", at: 2, width: 0.9 },
    { id: "d3", wall: "mid", kind: "door", at: 6, width: 0.9 },
    { id: "d4", wall: "bed-office", kind: "door", at: 1, width: 0.8 },
    { id: "w1", wall: "s", kind: "window", at: 2.5, width: 1.5 },
  ],
  devices: [],
  samples: [],
};
