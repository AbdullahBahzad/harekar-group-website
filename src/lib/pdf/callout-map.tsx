import { Circle, G, Line, Polygon, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { rtlAlign } from "./rtl";
import { iraqBorder } from "@/data/iraq";
import { governorateShapes } from "@/data/iraq-governorates";
import { eventPins } from "@/lib/report-geo";
import type { MappedEvent } from "./event-map";
import { fitBounds, projector } from "./event-map";
import { GOVERNORATE_LABEL } from "./report-labels";

/**
 * The "Events - Map" of the weekly, monthly, yearly and custom reports, in
 * the style of Harekar's own: each event's headline in a box, stacked in a
 * column beside the map, with a red arrow from the box to the event's place.
 * Several events at one place get one box each, all pointing to that place.
 * Events with no place are left off.
 *
 * Boxes are laid out automatically: sorted top to bottom by their place so
 * the arrows cross as little as possible, in one column on the left, or two
 * (left and right) when one would not fit. `chunkForCalloutMaps` splits a
 * long period across several map pages.
 */

const RED = "#e3342f";
const FONT = ["Caladea", "NotoNaskhArabic"];

/**
 * Box sizes: the full-page map, and the compact one of the six-week and
 * yearly reports, where three small maps (one per week or month) share a
 * landscape page as in Harekar's own risk assessment.
 */
type Dims = { boxW: number; gap: number; font: number; charW: number; lineH: number; place: number; gov: number; edge: number };
const FULL: Dims = { boxW: 150, gap: 4, font: 6.8, charW: 3.35, lineH: 8.4, place: 9, gov: 6.5, edge: 40 };
const COMPACT: Dims = { boxW: 78, gap: 2.5, font: 4.6, charW: 2.27, lineH: 5.7, place: 6.5, gov: 4.8, edge: 14 };
const dimsOf = (compact?: boolean) => (compact ? COMPACT : FULL);

const styles = StyleSheet.create({
  frame: { position: "relative", overflow: "hidden", borderWidth: 0.75, borderColor: "#b9b2a3" },
  box: {
    position: "absolute",
    backgroundColor: "#ffffff",
    borderWidth: 0.9,
    borderColor: "#1a1712",
    paddingHorizontal: 4,
    paddingVertical: 2.5,
  },
  boxText: { fontFamily: FONT, fontWeight: "bold", lineHeight: 1.2, textAlign: "justify" },
  caption: { position: "absolute", top: 3, right: 6, fontFamily: FONT, color: "#6f675a" },
  placeLabel: { position: "absolute", fontFamily: FONT, color: "#3d3a33" },
  govLabel: {
    position: "absolute",
    fontFamily: FONT,
    color: "#9a917f",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
});

function boxHeight(text: string, d: Dims): number {
  const pad = d === COMPACT ? 4 : 8;
  const perLine = Math.floor((d.boxW - pad) / d.charW);
  const lines = Math.max(1, Math.ceil(text.length / perLine));
  return lines * d.lineH + (d === COMPACT ? 3 : 5);
}

type Placed = MappedEvent & { lat: number; lng: number; place: string };

function placedOf(events: MappedEvent[]): Placed[] {
  return events.flatMap((event) => {
    const pin = eventPins(event.item)[0];
    if (!pin) return [];
    const place = event.item.area || (event.item.governorate ? GOVERNORATE_LABEL[event.item.governorate] : "") || "";
    return [{ ...event, lat: pin.lat, lng: pin.lng, place }];
  });
}

/** Splits events into groups that each fit on one map (two full columns of boxes). */
export function chunkForCalloutMaps(events: MappedEvent[], height: number, compact?: boolean): MappedEvent[][] {
  const d = dimsOf(compact);
  const placed = placedOf(events);
  const chunks: MappedEvent[][] = [];
  let current: MappedEvent[] = [];
  let used = 0;
  const capacity = 2 * (height - 16);
  for (const event of placed) {
    const h = boxHeight(event.item.title, d) + d.gap;
    if (current.length > 0 && used + h > capacity) {
      chunks.push(current);
      current = [];
      used = 0;
    }
    current.push(event);
    used += h;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/** Spreads boxes down a column near their anchors' heights, without overlap. */
function stack(items: { anchorY: number; h: number }[], height: number, gap: number): number[] {
  const total = items.reduce((sum, it) => sum + it.h + gap, -gap);
  const mean = items.reduce((sum, it) => sum + it.anchorY, 0) / Math.max(items.length, 1);
  let y = Math.min(Math.max(8, mean - total / 2), Math.max(8, height - 8 - total));
  return items.map((it) => {
    const top = y;
    y += it.h + gap;
    return top;
  });
}

export function CalloutMap({
  events,
  width,
  height,
  compact,
  caption,
}: {
  events: MappedEvent[];
  width: number;
  height: number;
  /** Small boxes and type, for three maps to a page. */
  compact?: boolean;
  /** A line printed at the map's top edge, such as the week it covers. */
  caption?: string;
}) {
  const d = dimsOf(compact);
  const BOX_W = d.boxW;
  const GAP = d.gap;
  const placed = placedOf(events);
  if (placed.length === 0) return null;

  const heights = placed.map((e) => boxHeight(e.item.title, d));
  const needed = heights.reduce((sum, h) => sum + h + GAP, 0);
  const twoColumns = needed > height - 16;

  // The map is fitted to the space the box columns leave free.
  const left = BOX_W + d.edge;
  const right = twoColumns ? BOX_W + d.edge : d.edge * 0.6;
  const innerW = width - left - right;
  const bounds = fitBounds(placed, innerW, height);
  const projectInner = projector(bounds, height);
  const project = (lng: number, lat: number) => {
    const p = projectInner(lng, lat);
    return { x: p.x + left, y: p.y };
  };
  const points = (ring: [number, number][]) =>
    ring
      .map(([lng, lat]) => {
        const { x, y } = project(lng, lat);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const anchors = placed.map((e, i) => ({ e, i, ...project(e.lng, e.lat), h: heights[i] }));
  const midX = left + innerW / 2;
  const leftCol = anchors.filter((a) => !twoColumns || a.x <= midX).sort((a, b) => a.y - b.y);
  const rightCol = twoColumns ? anchors.filter((a) => a.x > midX).sort((a, b) => a.y - b.y) : [];
  const layout = [
    ...stack(leftCol.map((a) => ({ anchorY: a.y, h: a.h })), height, GAP).map((top, k) => ({ a: leftCol[k], top, x: 8, side: "left" as const })),
    ...stack(rightCol.map((a) => ({ anchorY: a.y, h: a.h })), height, GAP).map((top, k) => ({
      a: rightCol[k],
      top,
      x: width - BOX_W - 8,
      side: "right" as const,
    })),
  ];

  // One marker and label per place, however many events point at it.
  const places = new Map<string, { x: number; y: number; label: string; count: number }>();
  for (const a of anchors) {
    const key = `${a.x.toFixed(0)}:${a.y.toFixed(0)}`;
    const known = places.get(key);
    if (known) known.count += 1;
    else places.set(key, { x: a.x, y: a.y, label: a.e.place, count: 1 });
  }

  // Place names, skipping any that would print on top of one already placed.
  const placeLabels: { x: number; y: number; label: string }[] = [];
  // The busiest places are named first, so "Kirkuk" wins over a village beside it.
  for (const p of [...places.values()].sort((x, y) => y.count - x.count)) {
    if (!p.label) continue;
    if (placeLabels.some((q) => Math.abs(q.y - p.y) < 12 && Math.abs(q.x - p.x) < 60)) continue;
    placeLabels.push(p);
  }

  const govLabels = governorateShapes
    .map((shape) => {
      const largest = shape.rings.reduce((a, b) => (b.length > a.length ? b : a));
      const lng = largest.reduce((sum, [x]) => sum + x, 0) / largest.length;
      const lat = largest.reduce((sum, [, y]) => sum + y, 0) / largest.length;
      return { key: shape.key, ...project(lng, lat) };
    })
    .filter(({ x, y }) => x > left && x < width - right - 40 && y > 12 && y < height - 12)
    // A governorate name under a place name is just noise.
    .filter(({ x, y }) => !placeLabels.some((p) => Math.abs(p.y - y) < 22 && Math.abs(p.x - x) < 70));

  return (
    <View style={[styles.frame, { width, height }]}>
      <Svg width={width} height={height}>
        <Rect x={0} y={0} width={width} height={height} fill="#f1f1ee" />
        <Polygon points={points(iraqBorder)} fill="#f8f6f0" stroke="#d8c98f" strokeWidth={1.4} />
        {governorateShapes.flatMap((shape) =>
          shape.rings.map((ring, i) => (
            <Polygon key={`${shape.key}-${i}`} points={points(ring)} fill="none" stroke="#e2d9b8" strokeWidth={0.7} />
          )),
        )}
        {layout.map(({ a, top, x, side }) => {
          const fromX = side === "left" ? x + BOX_W : x;
          const fromY = top + a.h / 2;
          // Arrowhead: a small triangle at the place, pointing along the line.
          const angle = Math.atan2(a.y - fromY, a.x - fromX);
          const tipX = a.x - Math.cos(angle) * 4;
          const tipY = a.y - Math.sin(angle) * 4;
          const back = 6;
          const spread = 0.42;
          const p1 = `${(tipX - Math.cos(angle - spread) * back).toFixed(1)},${(tipY - Math.sin(angle - spread) * back).toFixed(1)}`;
          const p2 = `${(tipX - Math.cos(angle + spread) * back).toFixed(1)},${(tipY - Math.sin(angle + spread) * back).toFixed(1)}`;
          return (
            <G key={`line-${a.i}`}>
              <Line x1={fromX} y1={fromY} x2={tipX} y2={tipY} stroke={RED} strokeWidth={1} />
              <Polygon points={`${tipX.toFixed(1)},${tipY.toFixed(1)} ${p1} ${p2}`} fill={RED} />
            </G>
          );
        })}
        {[...places.values()].map((p, i) => (
          <Circle key={`pl-${i}`} cx={p.x} cy={p.y} r={3.2} fill="#3e8e41" stroke="#ffffff" strokeWidth={1} />
        ))}
      </Svg>

      {govLabels.map((label) => (
        <Text key={label.key} style={[styles.govLabel, { fontSize: d.gov, left: label.x - 20, top: label.y + 8 }]}>
          {GOVERNORATE_LABEL[label.key]}
        </Text>
      ))}
      {placeLabels.map((p, i) => (
          <Text key={`pt-${i}`} style={[styles.placeLabel, { fontSize: d.place, left: p.x + 6, top: p.y - d.place - 3 }]}>
            {p.label}
          </Text>
        ))}

      {layout.map(({ a, top, x }) => (
        <View
          key={`box-${a.i}`}
          style={[styles.box, { width: BOX_W, left: x, top }, compact ? { paddingHorizontal: 2, paddingVertical: 1.5, borderWidth: 0.6 } : {}]}
        >
          <Text style={[styles.boxText, { fontSize: d.font }, rtlAlign(a.e.item.title)]}>{a.e.item.title}</Text>
        </View>
      ))}
      {caption && <Text style={[styles.caption, { fontSize: compact ? 6.5 : 9 }]}>{caption}</Text>}
    </View>
  );
}
