import { centroid, area } from "./geometry.ts";
import { deviceHeight, wallThickness, type House, type Point } from "./model.ts";
import type { Recommendation, RoomSignal } from "./recommend.ts";
import { signalLevel, type HeatMap, type SignalLevel } from "./signal.ts";

/** One blue ramp, darker = stronger (validated ordinal ramp, light surface). */
export const LEVEL_COLOR: Record<SignalLevel, string> = {
  excellent: "#0e3d7e",
  good: "#1b64be",
  fair: "#257de0",
  weak: "#519ced",
  dead: "#84b9f3",
};

export const LEVEL_LABEL: Record<SignalLevel, string> = {
  excellent: "מצוין",
  good: "טוב",
  fair: "סביר",
  weak: "חלש",
  dead: "כמעט אין",
};

/** Left-to-right isolate, so "-60" keeps its minus on the left inside Hebrew text. */
export const ltr = (s: string | number) => `⁦${s}⁩`;

export const LEVEL_RANGE: Record<SignalLevel, string> = {
  excellent: `${ltr(-60)} ומעלה`,
  good: `${ltr(-60)} עד ${ltr(-67)}`,
  fair: `${ltr(-67)} עד ${ltr(-75)}`,
  weak: `${ltr(-75)} עד ${ltr(-85)}`,
  dead: `מתחת ל-${ltr(-85)}`,
};

const LEVELS = Object.keys(LEVEL_COLOR) as SignalLevel[];

const r2 = (v: number) => Math.round(v * 100) / 100;
const pt = (p: Point): Point => [r2(p[0]), r2(p[1])];

/**
 * GeoJSON FeatureCollection in local plan meters (not WGS84 lon/lat):
 * rooms as Polygons, walls as LineStrings, devices and samples as Points.
 * Private fields (ip, mac) are left out unless `withNetwork` is set.
 */
export function toGeoJSON(house: House, opts: { rooms?: RoomSignal[]; withNetwork?: boolean } = {}) {
  const bySignal = new Map(opts.rooms?.map((r) => [r.room, r]));
  const features: object[] = [];
  for (const r of house.rooms) {
    const s = bySignal.get(r.id);
    features.push({
      type: "Feature",
      id: r.id,
      geometry: { type: "Polygon", coordinates: [[...r.polygon, r.polygon[0]].map(pt)] },
      properties: {
        layer: "room",
        name: r.name,
        kind: r.kind,
        area: r2(area(r.polygon)),
        ...(s && { rssiMedian: s.median, rssiMin: s.min, level: s.level }),
      },
    });
  }
  for (const w of house.walls) {
    features.push({
      type: "Feature",
      id: w.id,
      geometry: { type: "LineString", coordinates: [pt(w.a), pt(w.b)] },
      properties: {
        layer: "wall",
        material: w.material,
        thickness: wallThickness(w),
        openings: house.openings.filter((o) => o.wall === w.id).map((o) => ({ id: o.id, kind: o.kind, at: o.at, width: o.width })),
      },
    });
  }
  for (const d of house.devices) {
    features.push({
      type: "Feature",
      id: d.id,
      geometry: { type: "Point", coordinates: pt(d.position) },
      properties: {
        layer: "device",
        name: d.name,
        kind: d.kind,
        room: d.room,
        height: deviceHeight(d),
        ...(d.entityId && { entityId: d.entityId }),
        ...(d.signalSensor && { signalSensor: d.signalSensor }),
        ...(opts.withNetwork && d.ip && { ip: d.ip }),
        ...(opts.withNetwork && d.mac && { mac: d.mac }),
      },
    });
  }
  house.samples.forEach((s, i) => {
    features.push({
      type: "Feature",
      id: `sample-${i + 1}`,
      geometry: { type: "Point", coordinates: pt(s.position) },
      properties: { layer: "sample", rssi: s.rssi, source: s.source, ...(s.deviceId && { deviceId: s.deviceId }), ...(s.room && { room: s.room }) },
    });
  });
  return {
    type: "FeatureCollection",
    name: house.name,
    crs_note: "local plan coordinates in meters, x right, y up; not WGS84",
    features,
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Marker shape per device kind, so identity is not color alone. */
function marker(kind: string, x: number, y: number): string {
  const ring = 'stroke="#ffffff" stroke-width="2"';
  switch (kind) {
    case "light":
      return `<circle cx="${x}" cy="${y}" r="6" fill="#191919" ${ring}/>`;
    case "ac":
      return `<rect x="${x - 9}" y="${y - 4}" width="18" height="8" rx="2" fill="#191919" ${ring}/>`;
    case "router":
    case "extender":
    case "access-point":
      return `<path d="M${x} ${y - 9}L${x + 9} ${y}L${x} ${y + 9}L${x - 9} ${y}Z" fill="${kind === "router" ? "#191919" : "#666666"}" ${ring}/>`;
    default:
      return `<path d="M${x} ${y - 7}L${x + 7} ${y + 6}L${x - 7} ${y + 6}Z" fill="#191919" ${ring}/>`;
  }
}

const KIND_LABEL: Record<string, string> = {
  light: "נורה",
  ac: "מזגן",
  router: "ראוטר",
  extender: "מגדיל טווח",
  "access-point": "נקודת גישה",
  switch: "מתג",
  sensor: "חיישן",
  other: "אחר",
};

export interface SvgOptions {
  /** Pixels per meter. */
  scale?: number;
  rooms?: RoomSignal[];
  recommendations?: Recommendation[];
  title?: string;
}

/**
 * 2D plan as SVG: heat map cells, walls (doors as gaps), room labels with the
 * median signal, device markers and suggested access points, plus a legend.
 * Every cell and marker has a <title> for hover.
 */
export function toSvg(house: House, heat: HeatMap | null, opts: SvgOptions = {}): string {
  const s = opts.scale ?? 60;
  const pad = 30;
  const all = house.rooms.flatMap((r) => r.polygon);
  const minX = Math.min(...all.map((p) => p[0]));
  const maxX = Math.max(...all.map((p) => p[0]));
  const minY = Math.min(...all.map((p) => p[1]));
  const maxY = Math.max(...all.map((p) => p[1]));
  const W = Math.round((maxX - minX) * s + pad * 2);
  const planH = Math.round((maxY - minY) * s + pad * 2);
  const kindCount = new Set(house.devices.map((d) => d.kind)).size + (opts.recommendations?.length ? 1 : 0);
  const legendH = 72 + Math.ceil(kindCount / Math.max(1, Math.floor((W - pad * 2) / 110))) * 24;
  const H = planH + legendH;
  const X = (x: number) => r2((x - minX) * s + pad);
  const Y = (y: number) => r2((maxY - y) * s + pad);

  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, sans-serif" direction="rtl">`);
  if (opts.title) out.push(`<title>${esc(opts.title)}</title>`);
  out.push(`<rect width="${W}" height="${H}" fill="#ffffff"/>`);

  if (heat) {
    out.push('<g data-layer="heat">');
    const c = r2(heat.cell * s);
    for (const cell of heat.cells) {
      out.push(`<rect x="${r2(X(cell.x) - c / 2)}" y="${r2(Y(cell.y) - c / 2)}" width="${c}" height="${c}" fill="${LEVEL_COLOR[signalLevel(cell.rssi)]}"><title>${ltr(`${cell.rssi} dBm`)}</title></rect>`);
    }
    out.push("</g>");
  }

  out.push('<g data-layer="rooms" fill="none" stroke="#c2c2c2" stroke-width="1">');
  for (const r of house.rooms) {
    out.push(`<polygon data-room="${esc(r.id)}" points="${r.polygon.map((p) => `${X(p[0])},${Y(p[1])}`).join(" ")}"/>`);
  }
  out.push("</g>");

  out.push('<g data-layer="walls" stroke-linecap="butt">');
  for (const w of house.walls) {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const ux = (w.b[0] - w.a[0]) / len;
    const uy = (w.b[1] - w.a[1]) / len;
    const at = (t: number): Point => [w.a[0] + ux * t, w.a[1] + uy * t];
    const ops = house.openings.filter((o) => o.wall === w.id).sort((a, b) => a.at - b.at);
    const color = w.material === "concrete" ? "#191919" : "#474747";
    const width = Math.max(2, r2(wallThickness(w) * s * 0.6));
    let from = 0;
    for (const o of ops) {
      const a = o.at - o.width / 2;
      const b = o.at + o.width / 2;
      if (a > from) out.push(`<line x1="${X(at(from)[0])}" y1="${Y(at(from)[1])}" x2="${X(at(a)[0])}" y2="${Y(at(a)[1])}" stroke="${color}" stroke-width="${width}"/>`);
      if (o.kind === "window") out.push(`<line x1="${X(at(a)[0])}" y1="${Y(at(a)[1])}" x2="${X(at(b)[0])}" y2="${Y(at(b)[1])}" stroke="#666666" stroke-width="2" stroke-dasharray="4 3"/>`);
      from = b;
    }
    if (from < len) out.push(`<line x1="${X(at(from)[0])}" y1="${Y(at(from)[1])}" x2="${X(w.b[0])}" y2="${Y(w.b[1])}" stroke="${color}" stroke-width="${width}"/>`);
  }
  out.push("</g>");

  const bySignal = new Map(opts.rooms?.map((r) => [r.room, r]));
  out.push('<g data-layer="labels" text-anchor="middle" fill="#191919">');
  for (const r of house.rooms) {
    const [cx, cy] = centroid(r.polygon);
    const sig = bySignal.get(r.id);
    // Above the center: ceiling lights usually sit right at the center.
    out.push(`<text x="${X(cx)}" y="${Y(cy) - (sig ? 30 : 16)}" font-size="13" font-weight="600" paint-order="stroke" stroke="#ffffff" stroke-width="3">${esc(r.name)}</text>`);
    if (sig) {
      out.push(`<text x="${X(cx)}" y="${Y(cy) - 16}" font-size="11" paint-order="stroke" stroke="#ffffff" stroke-width="3">${LEVEL_LABEL[sig.level]} · ${ltr(`${Math.round(sig.median)} dBm`)}</text>`);
    }
  }
  out.push("</g>");

  out.push('<g data-layer="devices">');
  for (const d of house.devices) {
    out.push(`<g data-device="${esc(d.id)}">${marker(d.kind, X(d.position[0]), Y(d.position[1]))}<title>${esc(d.name === KIND_LABEL[d.kind] ? d.name : `${d.name} (${KIND_LABEL[d.kind]})`)}</title></g>`);
  }
  out.push("</g>");

  if (opts.recommendations?.length) {
    out.push('<g data-layer="suggested" fill="none" stroke="#191919" stroke-width="2" stroke-dasharray="5 4">');
    opts.recommendations.forEach((rec, i) => {
      const x = X(rec.position[0]);
      const y = Y(rec.position[1]);
      out.push(`<circle cx="${x}" cy="${y}" r="14"><title>${rec.kind === "wired-ap" ? "נקודת גישה קווית" : "יחידת Mesh"} ${i + 1}</title></circle>`);
      out.push(`<text x="${x + 20}" y="${y - 12}" font-size="12" font-weight="700" text-anchor="middle" fill="#191919" stroke="#ffffff" stroke-width="3" stroke-dasharray="none" paint-order="stroke">${i + 1}</text>`);
    });
    out.push("</g>");
  }

  // Legend: signal classes (swatch + label + range), then marker shapes.
  // The SVG is rtl, so text-anchor "start" puts the text's right edge at x.
  const ly = planH + 8;
  out.push(`<g data-layer="legend" font-size="11" fill="#666666">`);
  if (heat) {
    LEVELS.forEach((lv, i) => {
      const x = W - pad - i * 110;
      out.push(`<rect x="${x - 14}" y="${ly}" width="14" height="14" rx="2" fill="${LEVEL_COLOR[lv]}"/>`);
      out.push(`<text x="${x - 20}" y="${ly + 11}" text-anchor="start" fill="#191919">${LEVEL_LABEL[lv]}</text>`);
      out.push(`<text x="${x - 20}" y="${ly + 26}" text-anchor="start">${LEVEL_RANGE[lv]}</text>`);
    });
  }
  const kinds = [...new Set(house.devices.map((d) => d.kind))];
  if (opts.recommendations?.length) kinds.push("suggested" as never);
  const perRow = Math.max(1, Math.floor((W - pad * 2) / 110));
  kinds.forEach((k, i) => {
    const x = W - pad - (i % perRow) * 110;
    const y = ly + 56 + Math.floor(i / perRow) * 24;
    if ((k as string) === "suggested") {
      out.push(`<circle cx="${x - 8}" cy="${y}" r="7" fill="none" stroke="#191919" stroke-width="2" stroke-dasharray="3 2"/>`);
      out.push(`<text x="${x - 20}" y="${y + 4}" text-anchor="start" fill="#191919">מיקום מומלץ</text>`);
    } else {
      out.push(marker(k, x - 8, y));
      out.push(`<text x="${x - 20}" y="${y + 4}" text-anchor="start" fill="#191919">${KIND_LABEL[k]}</text>`);
    }
  });
  out.push("</g>");
  out.push("</svg>");
  return out.join("\n");
}
