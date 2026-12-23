import { Circle, Image, Polygon, Svg, Text, View } from "@react-pdf/renderer";
import type { ReportElement } from "@/lib/report-design";
import { mapGeometry } from "@/lib/report-map-geometry";
import type { GovernorateKey, ReportNewsItem, ThreatLevel } from "@/lib/report-shape";
import { RichText } from "./rich-pdf";

/**
 * Elements inserted in the report editor (text boxes, images, tables,
 * dividers, callout boxes, maps, page breaks), as printed. On the cover and
 * added pages they sit where they were placed (points, absolute); on pages
 * whose content flows they sit in the flow at their anchor, at their width.
 * Plain function components, so `report-look.ts` can restyle them.
 */

export type PrintElement = ReportElement & { image?: Buffer | null };

export type ElementContext = {
  accent: string;
  dark: string;
  ink: string;
  font: string[];
  events: { number: number; item: ReportNewsItem }[];
  risk: Partial<Record<GovernorateKey, ThreatLevel>>;
  threatColors: Record<ThreatLevel, string>;
};

const TONES = {
  gold: { bg: "#fbf3d9", bar: "#c9a227" },
  blue: { bg: "#e8f0fa", bar: "#1f5080" },
  red: { bg: "#fbe9e7", bar: "#c62828" },
  grey: { bg: "#f2f2f2", bar: "#7a7a7a" },
};

export function MapSvg({
  width,
  height,
  focus,
  ctx,
  colourByRisk = true,
}: {
  width: number;
  height: number;
  focus: "iraq" | "pins" | GovernorateKey;
  ctx: Pick<ElementContext, "events" | "risk" | "threatColors" | "dark" | "font">;
  colourByRisk?: boolean;
}) {
  const geo = mapGeometry({
    width,
    height,
    focus,
    events: ctx.events,
    risk: colourByRisk ? ctx.risk : undefined,
    threatColors: ctx.threatColors,
  });
  return (
    <View style={{ width, height, position: "relative", overflow: "hidden", borderWidth: 0.6, borderColor: "#b9b2a3" }}>
      <Svg width={width} height={height}>
        <Polygon points={`0,0 ${width},0 ${width},${height} 0,${height}`} fill="#eef0ee" />
        <Polygon points={geo.border} fill="#fbfaf6" stroke="#8d8576" strokeWidth={0.8} />
        {geo.polygons.map((p) => (
          <Polygon key={p.key} points={p.points} fill={p.fill} stroke={p.stroke} strokeWidth={p.strokeWidth} />
        ))}
        {geo.pins.map((pin, i) => (
          <Circle key={i} cx={pin.x} cy={pin.y} r={6} fill={ctx.dark} stroke="#ffffff" strokeWidth={1} />
        ))}
      </Svg>
      {geo.pins.map((pin, i) => (
        <Text
          key={i}
          style={{
            position: "absolute",
            left: pin.x - 6,
            top: pin.y - 3.6,
            width: 12,
            textAlign: "center",
            fontSize: 6,
            fontWeight: "bold",
            color: "#ffffff",
            fontFamily: ctx.font,
          }}
        >
          {pin.number}
        </Text>
      ))}
    </View>
  );
}

function Body({ element, ctx, width, height }: { element: PrintElement; ctx: ElementContext; width: number; height?: number }) {
  switch (element.type) {
    case "text":
      return <RichText html={element.html} style={{ fontSize: 10, lineHeight: 1.3, color: ctx.ink }} />;
    case "callout": {
      const tone = TONES[element.tone];
      return (
        <View style={{ backgroundColor: tone.bg, borderLeftWidth: 3, borderLeftColor: tone.bar, paddingVertical: 6, paddingHorizontal: 8, minHeight: height }}>
          <RichText html={element.html} style={{ fontSize: 9.5, lineHeight: 1.3, color: ctx.ink }} />
        </View>
      );
    }
    case "image":
      if (!element.image) return null;
      return (
        <View>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img>; alt text is kept on the element */}
          <Image
            src={element.image}
            style={{ width, height: height ? height - (element.caption ? 14 : 0) : undefined, objectFit: element.fit }}
          />
          {element.caption ? <Text style={{ fontSize: 7.5, fontStyle: "italic", color: "#555555", marginTop: 2 }}>{element.caption}</Text> : null}
        </View>
      );
    case "table": {
      const columns = Math.max(1, ...element.rows.map((r) => r.length));
      return (
        <View style={{ borderTopWidth: 0.6, borderLeftWidth: 0.6, borderColor: ctx.ink }}>
          {element.rows.map((row, r) => (
            <View key={r} style={{ flexDirection: "row" }} wrap={false}>
              {Array.from({ length: columns }, (_, c) => (
                <View
                  key={c}
                  style={{
                    width: `${100 / columns}%`,
                    borderRightWidth: 0.6,
                    borderBottomWidth: 0.6,
                    borderColor: ctx.ink,
                    padding: 3,
                    backgroundColor: element.header && r === 0 ? ctx.dark : "#ffffff",
                  }}
                >
                  <RichText
                    html={row[c] ?? ""}
                    style={{
                      fontSize: 8.5,
                      lineHeight: 1.25,
                      color: element.header && r === 0 ? "#ffffff" : ctx.ink,
                      fontWeight: element.header && r === 0 ? "bold" : "normal",
                    }}
                  />
                </View>
              ))}
            </View>
          ))}
        </View>
      );
    }
    case "divider":
      return (
        <View style={{ height: height ?? 6, justifyContent: "center" }}>
          <View style={{ borderBottomWidth: 1.4, borderBottomColor: element.color === "gold" ? ctx.accent : ctx.ink }} />
        </View>
      );
    case "map": {
      const h = height ?? Math.round(width * 0.8);
      return (
        <MapSvg
          width={width}
          height={h}
          focus={element.mapKind === "governorate" && element.governorate ? element.governorate : "pins"}
          ctx={ctx}
        />
      );
    }
    case "pagebreak":
      return null;
  }
}

/** Elements placed by position on a fixed page (the cover, an added page). */
export function AbsoluteElements({ elements, page, ctx }: { elements: PrintElement[]; page: string; ctx: ElementContext }) {
  const here = elements.filter((e) => e.page === page && e.type !== "pagebreak").sort((a, b) => a.z - b.z);
  return (
    <>
      {here.map((element) => (
        <View
          key={element.id}
          style={{ position: "absolute", left: element.x, top: element.y, width: element.w, height: element.h, overflow: "hidden" }}
        >
          <Body element={element} ctx={ctx} width={element.w} height={element.h} />
        </View>
      ))}
    </>
  );
}

/**
 * Elements in a flowing page at one anchor ("start", "end", "story:3"):
 * `textWidth` is the width the page's text runs at, in points.
 */
export function FlowElements({
  elements,
  page,
  anchor,
  ctx,
  textWidth,
}: {
  elements: PrintElement[];
  page: string;
  anchor: string;
  ctx: ElementContext;
  textWidth: number;
}) {
  const here = elements.filter((e) => e.page === page && e.anchor === anchor);
  if (here.length === 0) return null;
  return (
    <>
      {here.map((element) => {
        if (element.type === "pagebreak") return <View key={element.id} break />;
        const width = Math.round((textWidth * element.width) / 100);
        const height = element.type === "image" || element.type === "map" ? Math.round((width * element.h) / Math.max(1, element.w)) : undefined;
        return (
          <View
            key={element.id}
            wrap={element.type === "table"}
            style={{
              width,
              marginVertical: 5,
              alignSelf: element.align === "left" ? "flex-start" : element.align === "right" ? "flex-end" : "center",
            }}
          >
            <Body element={element} ctx={ctx} width={width} height={height} />
          </View>
        );
      })}
    </>
  );
}

/** Anchors that sit after a story: every "story:n" used on this page. */
export function storyAnchorsOn(elements: PrintElement[], page: string): Set<number> {
  const set = new Set<number>();
  for (const e of elements) {
    if (e.page !== page) continue;
    const m = /^story:(\d+)$/.exec(e.anchor);
    if (m) set.add(Number(m[1]));
  }
  return set;
}
