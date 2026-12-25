import { IRAQ_BOUNDS, iraqBorder } from "@/data/iraq";
import { governorateShapes } from "@/data/iraq-governorates";
import { eventPins, type EventPin } from "@/lib/report-geo";
import type { GovernorateKey, ReportNewsItem } from "@/lib/report-shape";

/**
 * Where everything on an event map goes: the zoom, the governorates, the
 * labels and the numbered pins. Shared by the PDF map (`pdf/event-map.tsx`)
 * and the report editor's copy of it, so both draw the same map.
 *
 * Client-safe: plain data and functions.
 */

export type MappedEvent = { number: number; item: ReportNewsItem; dateLabel?: string };

/** Default drawing size; a caller placing the map in a narrower box passes `width`. */
export const MAP_W = 531;
export const MAP_H = 380;
export const PIN = 13;

/** The smallest span the map zooms to, in degrees of latitude — about 280km. */
const MIN_SPAN_LAT = 2.5;

export type Bounds = { minLon: number; maxLon: number; minLat: number; maxLat: number };

/** Fits the pins, padded, at the map's aspect ratio, clamped to Iraq. */
export function fitBounds(points: { lat: number; lng: number }[], width: number, height: number): Bounds {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const k = Math.cos((midLat * Math.PI) / 180);

  let spanLat = Math.max(Math.max(...lats) - Math.min(...lats) + 1.2, MIN_SPAN_LAT);
  let spanLon = Math.max(...lngs) - Math.min(...lngs) + 1.2;
  // Widen whichever side is short so the box matches the map's shape.
  const aspect = width / height;
  if ((spanLon * k) / spanLat < aspect) spanLon = (spanLat * aspect) / k;
  else spanLat = (spanLon * k) / aspect;

  const cLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const cLon = (Math.min(...lngs) + Math.max(...lngs)) / 2;
  const fullLat = IRAQ_BOUNDS.maxLat - IRAQ_BOUNDS.minLat;
  if (spanLat >= fullLat) {
    // Nationwide: show all of Iraq, centred — its full height and full
    // width, so a tall narrow map does not cut off Basra or Anbar.
    spanLat = fullLat + 0.4;
    spanLon = IRAQ_BOUNDS.maxLon - IRAQ_BOUNDS.minLon + 0.4;
    if ((spanLon * k) / spanLat < aspect) spanLon = (spanLat * aspect) / k;
    else spanLat = (spanLon * k) / aspect;
    const lon0 = (IRAQ_BOUNDS.minLon + IRAQ_BOUNDS.maxLon) / 2;
    const lat0 = (IRAQ_BOUNDS.minLat + IRAQ_BOUNDS.maxLat) / 2;
    return {
      minLon: lon0 - spanLon / 2,
      maxLon: lon0 + spanLon / 2,
      minLat: lat0 - spanLat / 2,
      maxLat: lat0 + spanLat / 2,
    };
  }
  return {
    minLon: cLon - spanLon / 2,
    maxLon: cLon + spanLon / 2,
    minLat: cLat - spanLat / 2,
    maxLat: cLat + spanLat / 2,
  };
}

export function projector(b: Bounds, height: number) {
  const k = Math.cos((((b.minLat + b.maxLat) / 2) * Math.PI) / 180);
  const scale = height / (b.maxLat - b.minLat);
  return (lng: number, lat: number) => ({
    x: (lng - b.minLon) * k * scale,
    y: (b.maxLat - lat) * scale,
  });
}

export type EventMapLayout = {
  mapW: number;
  mapH: number;
  border: string;
  shapes: { key: GovernorateKey; points: string }[];
  labels: { key: GovernorateKey; x: number; y: number }[];
  pins: { event: MappedEvent & { pin: EventPin }; x: number; y: number }[];
  /** Each mapped event once, for the key table. */
  listed: (MappedEvent & { pin: EventPin })[];
  categoriesShown: (ReportNewsItem["category"] | null)[];
  approximate: boolean;
  showDates: boolean;
};

/** Null when no event has a place. */
export function eventMapLayout(events: MappedEvent[], width = MAP_W): EventMapLayout | null {
  const mapW = width;
  const mapH = Math.round((width * MAP_H) / MAP_W);
  // One pin per place: a story naming two places gets two pins with its number.
  const placed: (MappedEvent & { pin: EventPin })[] = events.flatMap((event) =>
    eventPins(event.item).map((pin) => ({ ...event, pin })),
  );
  if (placed.length === 0) return null;
  // The key table lists each mapped event once, however many pins it has.
  const listed = placed.filter(
    (event, i) => placed.findIndex((other) => other.number === event.number) === i,
  );

  const project = projector(fitBounds(placed.map((event) => event.pin), mapW, mapH), mapH);
  const points = (ring: [number, number][]) =>
    ring
      .map(([lng, lat]) => {
        const { x, y } = project(lng, lat);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  // Several events at one spot (most often a governorate centre) fan out in a
  // small ring so every number stays readable.
  const seen = new Map<string, number>();
  const pins = placed.map((event) => {
    const { x, y } = project(event.pin.lng, event.pin.lat);
    const key = `${Math.round(x / 6)}:${Math.round(y / 6)}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    const angle = (n * Math.PI) / 3;
    const r = n === 0 ? 0 : PIN * (1 + Math.floor((n - 1) / 6) * 0.9);
    return { event, x: x + Math.cos(angle) * r, y: y + Math.sin(angle) * r };
  });

  const labels = governorateShapes
    .map((shape) => {
      const largest = shape.rings.reduce((a, b) => (b.length > a.length ? b : a));
      const lng = largest.reduce((sum, [x]) => sum + x, 0) / largest.length;
      const lat = largest.reduce((sum, [, y]) => sum + y, 0) / largest.length;
      return { key: shape.key, ...project(lng, lat) };
    })
    .filter(({ x, y }) => x > 20 && x < mapW - 60 && y > 10 && y < mapH - 10);

  const categoriesShown = [
    ...new Set(placed.map((event) => event.item.category ?? null)),
  ];
  const approximate = placed.some((event) => event.pin.approximate);
  const showDates = events.some((event) => event.dateLabel);


  const shapes = governorateShapes.flatMap((shape) => shape.rings.map((ring) => ({ key: shape.key, points: points(ring) })));
  return { mapW, mapH, border: points(iraqBorder), shapes, labels, pins, listed, categoriesShown, approximate, showDates };
}
