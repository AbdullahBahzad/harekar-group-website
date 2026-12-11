import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { rtlAlign } from "./rtl";
import type { AorArea } from "@/lib/aor-area";
import { AorMap } from "./aor-map";
import { orderReportEvents } from "@/lib/report-order";
import type { GovernorateKey, ReportNewsItem, ThreatLevel } from "@/lib/report-shape";
import { REPORT_REGION_HEADING } from "./report-labels";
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
  aorArea: AorArea | null;
  logo: Buffer | null;
};

export { AorMap };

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
});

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
  clientLogo: chosenLogo,
  harekarEmergency = "07504457862 – 07504580092",
}: {
  date: Date;
  dateLabel: string;
  kurdistanThreat: ThreatLevel;
  iraqThreat: ThreatLevel;
  items: ReportNewsItem[];
  client: ReportClientInfo | null;
  logo: Buffer;
  /** Harekar's emergency line, from Report settings. */
  harekarEmergency?: string;
  /** The logo in the client's place when the download picked one (null = none); otherwise the client's own. */
  clientLogo?: Buffer | null;
}) {
  const clientLogo = chosenLogo !== undefined ? chosenLogo : (client?.logo ?? null);
  const { sections } = orderReportEvents(items);
  const aor = client?.aorGovernorates ?? [];

  return (
    <Document title={`Short Summaries of Major Events — ${dateLabel}`} author="Harekar For Private Guarding">
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
          <Image src={logo} style={styles.harekarLogo} />
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
          {clientLogo && <Image src={clientLogo} style={styles.clientLogo} />}
        </View>
        <Text style={styles.title}>Short Summaries of Major Events in Kurdistan</Text>
        <Text style={styles.date}>{dateLabel}</Text>

        <View style={styles.aor} wrap={false}>
          <View style={styles.aorMap}>
            <AorMap governorates={aor} items={items} area={client?.aorArea} name={client?.aorName} />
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
            <Text style={styles.aorBig}>{client?.emergencyNumbers || harekarEmergency}</Text>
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
                    <Text style={[reportStyles.bulletText, rtlAlign(summaryOf(item))]}>{summaryOf(item)}</Text>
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
