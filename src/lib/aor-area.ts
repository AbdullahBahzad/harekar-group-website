/**
 * A client's area of responsibility (AOR) as an outline — an oil block, a
 * site, a city — drawn by clicking on the map in the admin, and printed as
 * the zoomed-in AOR map of their reports. [longitude, latitude] points, as
 * everywhere else in this codebase. Client-safe.
 */
export type AorArea = [number, number][];

export const MAX_AOR_POINTS = 200;

/** A stored or posted outline, or null when it is missing or not a usable shape in or near Iraq. */
export function parseAorArea(value: unknown): AorArea | null {
  const raw = typeof value === "string" ? safeJson(value) : value;
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > MAX_AOR_POINTS) return null;
  const points: AorArea = [];
  for (const point of raw) {
    if (!Array.isArray(point) || point.length !== 2) return null;
    const [lng, lat] = point.map(Number);
    if (!(lng >= 37 && lng <= 50 && lat >= 28 && lat <= 39)) return null;
    points.push([Math.round(lng * 10000) / 10000, Math.round(lat * 10000) / 10000]);
  }
  return points;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** A rough circle, for a city or site AOR given by its centre. */
export function circleArea(lat: number, lng: number, radiusKm: number, sides = 16): AorArea {
  const dLat = radiusKm / 111;
  const dLng = radiusKm / (111 * Math.cos((lat * Math.PI) / 180));
  return Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * 2 * Math.PI;
    return [Math.round((lng + dLng * Math.cos(a)) * 10000) / 10000, Math.round((lat + dLat * Math.sin(a)) * 10000) / 10000];
  });
}
