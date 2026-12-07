import type { House } from "./model.ts";

/**
 * A made-up 10 x 8 m apartment for tests and demos. Not a real home.
 * Living room (west), office with the router (south-east), a concrete safe
 * room (north-east) and a bedroom (north-west).
 */
export const SAMPLE_HOUSE: House = {
  version: 1,
  name: "Sample apartment",
  ceiling: 2.7,
  rooms: [
    { id: "living", name: "סלון", kind: "room", polygon: [[0, 0], [6, 0], [6, 5], [0, 5]] },
    { id: "office", name: "משרד", kind: "room", polygon: [[6, 0], [10, 0], [10, 4], [6, 4]] },
    { id: "mamad", name: "ממ\"ד", kind: "safe-room", polygon: [[6, 4], [10, 4], [10, 8], [6, 8]] },
    { id: "bedroom", name: "חדר שינה", kind: "room", polygon: [[0, 5], [6, 5], [6, 8], [0, 8]] },
  ],
  walls: [
    { id: "s", a: [0, 0], b: [10, 0], material: "exterior" },
    { id: "e", a: [10, 0], b: [10, 8], material: "exterior" },
    { id: "n", a: [10, 8], b: [0, 8], material: "exterior" },
    { id: "w", a: [0, 8], b: [0, 0], material: "exterior" },
    { id: "living-office", a: [6, 0], b: [6, 4], material: "block" },
    { id: "living-mamad", a: [6, 4], b: [6, 5], material: "concrete" },
    { id: "office-mamad", a: [6, 4], b: [10, 4], material: "concrete" },
    { id: "mamad-bedroom", a: [6, 5], b: [6, 8], material: "concrete" },
    { id: "living-bedroom", a: [0, 5], b: [6, 5], material: "block", thickness: 0.1 },
  ],
  openings: [
    { id: "door-office", wall: "living-office", kind: "door", at: 2, width: 0.9 },
    { id: "door-mamad", wall: "office-mamad", kind: "door", at: 0.6, width: 0.8 },
    { id: "door-bedroom", wall: "living-bedroom", kind: "door", at: 5, width: 0.8 },
    { id: "window-living", wall: "s", kind: "window", at: 3, width: 2 },
    { id: "window-bedroom", wall: "n", kind: "window", at: 7, width: 1.2 },
  ],
  devices: [
    { id: "router", name: "ראוטר", kind: "router", room: "office", position: [9.5, 0.5] },
    { id: "extender", name: "מגדיל טווח", kind: "extender", room: "living", position: [0.5, 2.5] },
    { id: "light-living", name: "Living", kind: "light", room: "living", position: [3, 2.5], entityId: "light.sample_living", ip: "10.0.0.11", mac: "aa:bb:cc:00:00:01" },
    { id: "light-office", name: "Office", kind: "light", room: "office", position: [8, 2], entityId: "light.sample_office", signalSensor: "sensor.sample_office_signal_strength" },
    { id: "light-mamad", name: "Mamad", kind: "light", room: "mamad", position: [8, 6], entityId: "light.sample_mamad" },
    { id: "light-bedroom", name: "Bedroom", kind: "light", room: "bedroom", position: [3, 6.5], entityId: "light.sample_bedroom" },
    { id: "ac-bedroom", name: "AC", kind: "ac", room: "bedroom", position: [0.2, 6.5], entityId: "climate.sample_bedroom_ac" },
    { id: "boiler", name: "Boiler", kind: "switch", room: "bedroom", position: [5.5, 7.5] },
  ],
  samples: [
    { position: [3, 2.5], rssi: -58, source: "bulb", deviceId: "light-living", room: "living" },
    { position: [8, 2], rssi: -50, source: "bulb", deviceId: "light-office", room: "office" },
    { position: [8, 6], rssi: -86, source: "bulb", deviceId: "light-mamad", room: "mamad" },
    { position: [3, 6.5], rssi: -70, source: "bulb", deviceId: "light-bedroom", room: "bedroom" },
    { position: [1, 7], rssi: -66, source: "phone", n: 20 },
  ],
};
