import { Circle, Polygon, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { iraqBorder } from "@/data/iraq";
import { governorateShapes } from "@/data/iraq-governorates";
import type { AorArea } from "@/lib/aor-area";
import { PLACES } from "@/lib/places";
import { eventPins } from "@/lib/report-geo";
import type { GovernorateKey, ReportNewsItem } from "@/lib/report-shape";
import { fitBounds, projector, type Bounds } from "./event-map";
import { GOVERNORATE_LABEL } from "./report-labels";

/**
 * The client's area of responsibility (AOR), for the Short Summaries and the
 * Weekly/Monthly covers. With an outline drawn in the admin it is zoomed in
 * on that block or site, as on Harekar's own covers (the Garmian block in
 * dark green, nearby towns named); without one, the AOR's governorates are
 * shaded on the region. The period's events in view are pinned in red.
 */

const styles = StyleSheet.create({
  town: { position: "absolute", fontSize: 6.3, fontWeight: "bold", color: "#2b2a22", textTransform: "uppercase" },
  gov: { position: "absolute", fontSize: 6.5, color: "#6f675a", textTransform: "uppercase" },
  areaName: {
    position: "absolute",
    fontSize: 7.5,
    fontWeight: "bold",
    color: "#ffffff",
    textAlign: "center",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    backgroundColor: "#18310f",
    paddingVertical: 1.5,
  },
});

/** The outline's box, padded so towns around it show, at the map's shape. */
function frameOf(area: AorArea, width: number, height: number): Bounds {
  const lngs = area.map(([lng]) => lng);
  const lats = area.map(([, lat]) => lat);
  const span = Math.max(Math.max(...lngs) - Math.min(...lngs), Math.max(...lats) - Math.min(...lats));
  const pad = Math.max(0.2, span * 0.55);
  let minLon = Math.min(...lngs) - pad;
  let maxLon = Math.max(...lngs) + pad;
  let minLat = Math.min(...lats) - pad;
  let maxLat = Math.max(...lats) + pad;
  const k = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const aspect = width / height;
  const lonSpan = maxLon - minLon;
  const latSpan = maxLat - minLat;
  if ((lonSpan * k) / latSpan < aspect) {
    const extra = (latSpan * aspect) / k - lonSpan;
    minLon -= extra / 2;
    maxLon += extra / 2;
  } else {
    const extra = (lonSpan * k) / aspect - latSpan;
    minLat -= extra / 2;
    maxLat += extra / 2;
  }
  return { minLon, maxLon, minLat, maxLat };
}

const ALL_TOWNS = Object.values(PLACES).flatMap((place) => [
  { name: place.capital.name, lat: place.capital.lat, lng: place.capital.lng, capital: true },
  ...place.towns.map((town) => ({ name: town.area, lat: town.lat, lng: town.lng, capital: false })),
]);

export function AorMap({
  governorates,
  items,
  area,
  name,
  width = 300,
  height = 190,
}: {
  governorates: GovernorateKey[];
  items: ReportNewsItem[];
  area?: AorArea | null;
  name?: string | null;
  width?: number;
  height?: number;
}) {
  const shaded = governorates.length > 0 ? governorates : (["ERBIL", "SULAYMANIYAH", "DUHOK", "HALABJA"] as GovernorateKey[]);
  const bounds = area
    ? frameOf(area, width, height)
    : fitBounds(
        governorateShapes.filter((s) => shaded.includes(s.key)).flatMap((s) => s.rings.flat()).map(([lng, lat]) => ({ lng, lat })),
        width,
        height,
      );
  const project = projector(bounds, height);
  const inside = ({ x, y }: { x: number; y: number }, margin = 0) => x >= margin && x <= width - margin && y >= margin && y <= height - margin;
  const pts = (ring: [number, number][]) =>
    ring.map(([lng, lat]) => { const { x, y } = project(lng, lat); return `${x.toFixed(1)},${y.toFixed(1)}`; }).join(" ");

  const pins = items.flatMap((item) => eventPins(item)).map((pin) => project(pin.lng, pin.lat)).filter((p) => inside(p));

  // The outline's centre, for its name.
  const centre = area
    ? project(area.reduce((s, [lng]) => s + lng, 0) / area.length, area.reduce((s, [, lat]) => s + lat, 0) / area.length)
    : null;
  // Sized to the name, so the label stays readable however small the block is.
  const nameWidth = Math.min(width - 12, (name?.length ?? 0) * 4.9 + 10);

  // Towns around the area, the capitals first, none on top of another or of the area's name.
  const towns: { name: string; x: number; y: number }[] = [];
  if (area) {
    for (const town of [...ALL_TOWNS].sort((a, b) => Number(b.capital) - Number(a.capital))) {
      const p = project(town.lng, town.lat);
      if (!inside(p, 6) || p.x > width - 40) continue;
      if (towns.some((q) => Math.abs(q.y - p.y) < 10 && Math.abs(q.x - p.x) < 55)) continue;
      if (centre && Math.abs(p.y - centre.y) < 12 && Math.abs(p.x - centre.x) < nameWidth / 2 + 10) continue;
      towns.push({ name: town.name, ...p });
      if (towns.length >= 8) break;
    }
  }

  const govLabels = area
    ? []
    : governorateShapes
        .filter((s) => shaded.includes(s.key))
        .map((shape) => {
          const ring = shape.rings.reduce((a, b) => (b.length > a.length ? b : a));
          return {
            key: shape.key,
            ...project(ring.reduce((s, [x]) => s + x, 0) / ring.length, ring.reduce((s, [, y]) => s + y, 0) / ring.length),
          };
        });

  return (
    <View style={{ width, height, position: "relative", overflow: "hidden" }}>
      <Svg width={width} height={height}>
        <Rect x={0} y={0} width={width} height={height} fill={area ? "#f1ead0" : "#eef0ef"} />
        <Polygon points={pts(iraqBorder)} fill={area ? "#f6efd8" : "#f8f6f0"} stroke="#8d8576" strokeWidth={0.8} />
        {governorateShapes.flatMap((shape) =>
          shape.rings.map((ring, i) => {
            const on = !area && shaded.includes(shape.key);
            return (
              <Polygon
                key={`${shape.key}-${i}`}
                points={pts(ring)}
                fill={on ? "#f6e3a8" : "none"}
                stroke={on ? "#b8860b" : area ? "#c2b27f" : "#d4cbb5"}
                strokeWidth={on ? 1.2 : 0.7}
              />
            );
          }),
        )}
        {area && <Polygon points={pts(area)} fill="#2f5a1f" fillOpacity={0.92} stroke="#18310f" strokeWidth={1.2} />}
        {towns.map((town) => (
          <Circle key={town.name} cx={town.x} cy={town.y} r={1.9} fill="#2b2a22" />
        ))}
        {pins.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={3.4} fill="#d62828" stroke="#ffffff" strokeWidth={1} />
        ))}
      </Svg>
      {towns.map((town) => (
        <Text key={town.name} style={[styles.town, { left: town.x + 3.5, top: town.y - 4.5 }]}>
          {town.name}
        </Text>
      ))}
      {centre && name && (
        <Text
          style={[
            styles.areaName,
            { left: Math.min(Math.max(4, centre.x - nameWidth / 2), width - nameWidth - 4), top: centre.y - 5.5, width: nameWidth },
          ]}
        >
          {name}
        </Text>
      )}
      {govLabels.map((l) => (
        <Text key={l.key} style={[styles.gov, { left: l.x - 22, top: l.y }]}>
          {GOVERNORATE_LABEL[l.key]}
        </Text>
      ))}
    </View>
  );
}
