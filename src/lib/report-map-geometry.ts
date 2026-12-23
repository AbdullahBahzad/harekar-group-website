import { IRAQ_BOUNDS, iraqBorder } from "@/data/iraq";
import { governorateShapes } from "@/data/iraq-governorates";
import { eventPins } from "@/lib/report-geo";
import type { GovernorateKey, ReportNewsItem, ThreatLevel } from "@/lib/report-shape";

/**
 * The drawing of a report map — governorates (coloured by their risk when the
 * caller gives colours), Iraq's border, and one numbered pin per story place —
 * as plain shapes in the map's own pixel space. The PDF draws these with
 * react-pdf's <Svg>, the report editor with an HTML <svg>, so both show the
 * same map. Client-safe.
 */

export type MapPolygon = { key: string; points: string; fill: string; stroke: string; strokeWidth: number };
export type MapPin = { x: number; y: number; number: number };
export type MapGeometry = { width: number; height: number; border: string; polygons: MapPolygon[]; pins: MapPin[] };

type Bounds = { minLon: number; maxLon: number; minLat: number; maxLat: number };

function fit(points: { lat: number; lng: number }[], width: number, height: number, minSpan = 2.5): Bounds {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const k = Math.cos((midLat * Math.PI) / 180);
  let spanLat = Math.max(Math.max(...lats) - Math.min(...lats) + 0.6, minSpan);
  let spanLon = Math.max(...lngs) - Math.min(...lngs) + 0.6;
  const aspect = width / height;
  if ((spanLon * k) / spanLat < aspect) spanLon = (spanLat * aspect) / k;
  else spanLat = (spanLon * k) / aspect;
  const cLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const cLon = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  return { minLon: cLon - spanLon / 2, maxLon: cLon + spanLon / 2, minLat: cLat - spanLat / 2, maxLat: cLat + spanLat / 2 };
}

function project(b: Bounds, height: number) {
  const k = Math.cos((((b.minLat + b.maxLat) / 2) * Math.PI) / 180);
  const scale = height / (b.maxLat - b.minLat);
  return (lng: number, lat: number) => ({ x: (lng - b.minLon) * k * scale, y: (b.maxLat - lat) * scale });
}

const WHOLE_IRAQ = [
  { lat: IRAQ_BOUNDS.minLat, lng: IRAQ_BOUNDS.minLon },
  { lat: IRAQ_BOUNDS.maxLat, lng: IRAQ_BOUNDS.maxLon },
];

/**
 * `focus`: "iraq" = the whole country; "pins" = zoomed to the pins (whole
 * country when there are none); a governorate key = that governorate.
 */
export function mapGeometry({
  width,
  height,
  focus,
  events = [],
  risk,
  threatColors,
}: {
  width: number;
  height: number;
  focus: "iraq" | "pins" | GovernorateKey;
  events?: { number: number; item: ReportNewsItem }[];
  /** Governorate → risk, to colour the map from the risk matrix. */
  risk?: Partial<Record<GovernorateKey, ThreatLevel>>;
  threatColors?: Record<ThreatLevel, string>;
}): MapGeometry {
  const pinsLngLat = events.flatMap(({ number, item }) => eventPins(item).map((pin) => ({ number, lat: pin.lat, lng: pin.lng })));
  let frame: { lat: number; lng: number }[] = WHOLE_IRAQ;
  let minSpan = 2.5;
  if (focus === "pins" && pinsLngLat.length > 0) frame = pinsLngLat;
  else if (focus !== "iraq" && focus !== "pins") {
    const shape = governorateShapes.find((s) => s.key === focus);
    if (shape) {
      frame = shape.rings.flat().map(([lng, lat]) => ({ lng, lat }));
      minSpan = 0.6;
    }
  }
  const p = project(fit(frame, width, height, minSpan), height);
  const pts = (ring: [number, number][]) =>
    ring
      .map(([lng, lat]) => {
        const { x, y } = p(lng, lat);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  const highlight = focus !== "iraq" && focus !== "pins" ? focus : null;
  const polygons: MapPolygon[] = governorateShapes.flatMap((shape) =>
    shape.rings.map((ring, i) => {
      const level = risk?.[shape.key];
      const fill =
        level && threatColors
          ? tint(threatColors[level], 0.45)
          : highlight === shape.key
            ? "#e9d6a4"
            : "#f4f1ea";
      return {
        key: `${shape.key}-${i}`,
        points: pts(ring),
        fill,
        stroke: highlight === shape.key ? "#5b5034" : "#a8977a",
        strokeWidth: highlight === shape.key ? 1.2 : 0.5,
      };
    }),
  );
  const pins = pinsLngLat
    .map((pin) => ({ number: pin.number, ...p(pin.lng, pin.lat) }))
    .filter(({ x, y }) => x >= 0 && y >= 0 && x <= width && y <= height);
  return { width, height, border: pts(iraqBorder), polygons, pins };
}

/** Lightens a hex colour towards white, for map fills that keep labels readable. */
export function tint(hex: string, amount = 0.55): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}
