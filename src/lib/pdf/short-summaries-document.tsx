import { Circle, Document, Image, Page, Polygon, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { iraqBorder } from "@/data/iraq";
import { governorateShapes } from "@/data/iraq-governorates";
import { eventPins } from "@/lib/report-geo";
import { orderReportEvents } from "@/lib/report-order";
import type { GovernorateKey, ReportNewsItem, ThreatLevel } from "@/lib/report-shape";
import { fitBounds, projector } from "./event-map";
import { GOVERNORATE_LABEL, REPORT_REGION_HEADING } from "./report-labels";
import { Contact, HeadRow, REPORT_FONT, REPORT_INK, Row, THREAT_LABEL, dayLabel, reportStyles } from "./report-document";

/**
 * "Short Summaries of Major Events in Kurdistan" — the day's news for one
 * client: a header with Harekar's and the client's logos, the client's area
 * (AOR) box with its map and emergency number, then the news as bullet points
 * without titles under the three region headings. Only ever without sources.
 *
 * A first version, built before the client's own Short Summaries file
 * arrived: the parts and their order follow their request of 28 Nov 2026,
 * and positions and sizes will be matched to the original once it is here.
 */

export type ReportClientInfo = {
  name: string;
  emergencyNumbers: string | null;
  aorName: string | null;
  aorGovernorates: GovernorateKey[];
  logo: Buffer | null;
};

const styles = StyleSheet.create({
  page: { fontFamily: REPORT_FONT, color: REPORT_INK, paddingTop: 14, paddingBottom: 18, paddingHorizontal: 14 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  harekarLogo: { width: 150, height: 58, objectFit: "contain" },
  clientLogo: { maxWidth: 130, maxHeight: 58, objectFit: "contain" },
  title: { fontSize: 15, fontWeight: "bold", textAlign: "center" },
  date: { fontSize: 10.5, textAlign: "center", marginTop: 2, marginBottom: 8 },
  aor: { flexDirection: "row", borderWidth: 0.9, borderColor: REPORT_INK, marginBottom: 10 },
  aorMap: { width: 300, borderRightWidth: 0.9, borderRightColor: REPORT_INK },
  aorSide: { flex: 1, padding: 8 },
  aorHeading: { fontSize: 9, fontWeight: "bold", textDecoration: "underline", marginBottom: 4 },
  aorText: { fontSize: 9.5, marginBottom: 8 },
  aorBig: { fontSize: 11, fontWeight: "bold", marginBottom: 8 },
  mapLabel: { position: "absolute", fontSize: 6.5, color: "#6f675a", textTransform: "uppercase" },
});

const MAP_W = 300;
const MAP_H = 190;

/** The client's area: its governorates shaded, the day's events in it pinned. */
export function AorMap({ governorates, items }: { governorates: GovernorateKey[]; items: ReportNewsItem[] }) {
  const area = governorates.length > 0 ? governorates : (["ERBIL", "SULAYMANIYAH", "DUHOK", "HALABJA"] as GovernorateKey[]);
  const shapes = governorateShapes.filter((s) => area.includes(s.key));
  const ringPoints = shapes.flatMap((s) => s.rings.flat()).map(([lng, lat]) => ({ lng, lat }));
  const project = projector(fitBounds(ringPoints, MAP_W, MAP_H), MAP_H);
  const pts = (ring: [number, number][]) =>
    ring.map(([lng, lat]) => {
      const { x, y } = project(lng, lat);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
  const pins = items.flatMap((item) => eventPins(item)).map((pin) => project(pin.lng, pin.lat))
    .filter(({ x, y }) => x >= 0 && x <= MAP_W && y >= 0 && y <= MAP_H);
  const labels = shapes.map((shape) => {
    const ring = shape.rings.reduce((a, b) => (b.length > a.length ? b : a));
    const lng = ring.reduce((s, [x]) => s + x, 0) / ring.length;
    const lat = ring.reduce((s, [, y]) => s + y, 0) / ring.length;
    return { key: shape.key, ...project(lng, lat) };
  });

  return (
    <View style={{ width: MAP_W, height: MAP_H, position: "relative", overflow: "hidden" }}>
      <Svg width={MAP_W} height={MAP_H}>
        <Rect x={0} y={0} width={MAP_W} height={MAP_H} fill="#eef0ef" />
        <Polygon points={pts(iraqBorder)} fill="#f8f6f0" stroke="#8d8576" strokeWidth={0.8} />
        {governorateShapes.flatMap((shape) =>
          shape.rings.map((ring, i) => (
            <Polygon
              key={`${shape.key}-${i}`}
              points={pts(ring)}
              fill={area.includes(shape.key) ? "#f6e3a8" : "none"}
              stroke={area.includes(shape.key) ? "#b8860b" : "#d4cbb5"}
              strokeWidth={area.includes(shape.key) ? 1.2 : 0.6}
            />
          )),
        )}
        {pins.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={3.4} fill="#d62828" stroke="#ffffff" strokeWidth={1} />
        ))}
      </Svg>
      {labels.map((l) => (
        <Text key={l.key} style={[styles.mapLabel, { left: l.x - 22, top: l.y }]}>
          {GOVERNORATE_LABEL[l.key]}
        </Text>
      ))}
    </View>
  );
}

/** An event's bullet: the analyst's short summary, otherwise the first two sentences. */
function summaryOf(item: ReportNewsItem): string {
  const own = item.shortSummary?.trim();
  if (own) return own;
  const sentences = item.body.match(/[^.!?]+[.!?]+(\s|$)/g);
  return sentences ? sentences.slice(0, 2).join("").trim() : item.body.trim() || item.title;
}

export function ShortSummariesDocument({
  date,
  dateLabel,
  kurdistanThreat,
  iraqThreat,
  items,
  client,
  logo,
}: {
  date: Date;
  dateLabel: string;
  kurdistanThreat: ThreatLevel;
  iraqThreat: ThreatLevel;
  items: ReportNewsItem[];
  client: ReportClientInfo | null;
  logo: Buffer;
}) {
  const { sections } = orderReportEvents(items);
  const aor = client?.aorGovernorates ?? [];

  return (
    <Document title={`Short Summaries of Major Events — ${dateLabel}`} author="Harekar For Private Guarding">
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
          <Image src={logo} style={styles.harekarLogo} />
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
          {client?.logo && <Image src={client.logo} style={styles.clientLogo} />}
        </View>
        <Text style={styles.title}>Short Summaries of Major Events in Kurdistan</Text>
        <Text style={styles.date}>{dateLabel}</Text>

        <View style={styles.aor} wrap={false}>
          <View style={styles.aorMap}>
            <AorMap governorates={aor} items={items} />
          </View>
          <View style={styles.aorSide}>
            <Text style={styles.aorHeading}>AREA OF RESPONSIBILITY</Text>
            <Text style={styles.aorBig}>{client?.aorName || "Kurdistan Region of Iraq"}</Text>
            {client && (
              <>
                <Text style={styles.aorHeading}>CLIENT</Text>
                <Text style={styles.aorText}>{client.name}</Text>
              </>
            )}
            <Text style={styles.aorHeading}>THREAT LEVEL</Text>
            <Text style={styles.aorText}>KURDISTAN: {THREAT_LABEL[kurdistanThreat]}</Text>
            <Text style={styles.aorText}>IRAQ WIDE: {THREAT_LABEL[iraqThreat]}</Text>
            <Text style={styles.aorHeading}>EMERGENCY #</Text>
            <Text style={styles.aorBig}>{client?.emergencyNumbers || "07504457862 – 07504580092"}</Text>
          </View>
        </View>

        <View style={reportStyles.table}>
          <Row label="Date:">
            <Text style={reportStyles.dateText}>{dayLabel(date)}</Text>
          </Row>
          {sections.map(({ region, events }) => (
            <View key={region}>
              <HeadRow>{REPORT_REGION_HEADING[region]}</HeadRow>
              <Row label="">
                {events.map(({ item, number }) => (
                  <View key={number} style={reportStyles.bulletRow} wrap={false}>
                    <Text style={reportStyles.bullet}>•</Text>
                    <Text style={reportStyles.bulletText}>{summaryOf(item)}</Text>
                  </View>
                ))}
              </Row>
            </View>
          ))}
          <Row label="">
            <Contact />
          </Row>
        </View>
      </Page>
    </Document>
  );
}
