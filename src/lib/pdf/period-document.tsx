import { Document, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { ACRONYM_COLUMNS } from "./acronyms";
import { CalloutMap, chunkForCalloutMaps } from "./callout-map";
import { AorMap, type ReportClientInfo } from "./short-summaries-document";
import { CLASSIFICATION_LABEL, GOVERNORATE_LABEL, REPORT_REGION_HEADING, locationLine } from "./report-labels";
import {
  Contact,
  HeadRow,
  REGION_GROUP_LABEL,
  REPORT_FONT,
  REPORT_INK,
  REPORT_LINK,
  REPORT_SHADOW,
  Row,
  THREAT_LABEL,
  TREND_LABEL,
  reportStyles,
} from "./report-document";
import { orderReportEvents } from "@/lib/report-order";
import { placesOf } from "@/lib/report-geo";
import { PERIOD_TITLE, periodLabel, type PeriodKind } from "@/lib/report-periods";
import {
  GOVERNORATES,
  REGION_GROUPS,
  type GovernorateRiskEntry,
  type ReportNewsItem,
  type ThreatLevel,
} from "@/lib/report-shape";

/**
 * The Weekly, Monthly, Yearly and Custom-dates reports, made automatically
 * from the Daily Security Reports saved in the period: cover, contents, then
 * the numbered sections — summary, events map (a box and red arrow per
 * event), events by area, the client's area of operations, threat levels,
 * emergency numbers and acronyms. Custom dates is titled "Security Report
 * Risk Assessment" and adds the North Iraq threat level.
 *
 * A first version, built before the client's own Weekly/Monthly/Custom files
 * arrived (28 Nov 2026): sections and order follow their request; layout and
 * wording will be matched to the originals once they are here.
 */

export type PeriodEvent = { item: ReportNewsItem; day: string };

export type PeriodPdfProps = {
  kind: PeriodKind;
  from: string;
  to: string;
  events: PeriodEvent[];
  kurdistanThreat: ThreatLevel | null;
  iraqThreat: ThreatLevel | null;
  northThreat: ThreatLevel | null;
  governorates: GovernorateRiskEntry[];
  client: ReportClientInfo | null;
  withSources: boolean;
  logo: Buffer;
  coverPhoto: Buffer;
};

const styles = StyleSheet.create({
  cover: { fontFamily: REPORT_FONT, color: REPORT_INK, position: "relative" },
  logoShadow: { position: "absolute", left: 40, top: 44, width: 200, height: 78, backgroundColor: REPORT_SHADOW },
  logoCard: {
    position: "absolute",
    left: 36,
    top: 40,
    width: 200,
    height: 78,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  logoImage: { width: 176, height: 68, objectFit: "contain" },
  clientLogoBox: { position: "absolute", right: 40, top: 40, width: 170, height: 80, alignItems: "flex-end", justifyContent: "center" },
  clientLogo: { maxWidth: 170, maxHeight: 80, objectFit: "contain" },
  coverTitleBlock: { position: "absolute", left: 40, right: 40, top: 170 },
  coverTitle: { fontSize: 26, fontWeight: "bold", color: "#1f3864", marginBottom: 8 },
  coverLine: { fontSize: 14, marginBottom: 5 },
  coverPhoto: { position: "absolute", left: 40, right: 40, top: 330, height: 300, objectFit: "cover" },
  coverPosture: { position: "absolute", left: 40, right: 40, top: 650 },
  postureLine: { fontSize: 11, marginBottom: 6 },
  bold: { fontWeight: "bold" },

  page: { fontFamily: REPORT_FONT, color: REPORT_INK, paddingTop: 30, paddingBottom: 40, paddingHorizontal: 28 },
  footer: { position: "absolute", bottom: 16, left: 28, right: 28, fontSize: 8, color: "#777", flexDirection: "row", justifyContent: "space-between" },
  h1: { fontSize: 15, fontWeight: "bold", color: "#1f3864", borderBottomWidth: 1.2, borderBottomColor: "#1f3864", paddingBottom: 3, marginBottom: 10 },
  h2: { fontSize: 11.5, fontWeight: "bold", marginTop: 8, marginBottom: 5 },
  p: { fontSize: 10, lineHeight: 1.35, textAlign: "justify", marginBottom: 6 },
  tocRow: { flexDirection: "row", fontSize: 12, marginBottom: 9 },
  tocNo: { width: 40, fontWeight: "bold" },
  note: { fontSize: 8.5, color: "#666", marginBottom: 6 },

  table: { borderTopWidth: 0.75, borderLeftWidth: 0.75, borderRightWidth: 0.75, borderColor: REPORT_INK, marginBottom: 8 },
  tr: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: REPORT_INK },
  th: { fontSize: 9, fontWeight: "bold", padding: 4, backgroundColor: "#e5dfec" },
  td: { fontSize: 9, padding: 4 },

  eventTitle: { fontSize: 9.4, fontWeight: "bold" },
  eventMeta: { fontSize: 7.8, fontStyle: "italic", color: "#4a442a", marginBottom: 1 },
  eventBody: { fontSize: 8.4, lineHeight: 1.22, textAlign: "justify" },
  eventUrl: { fontSize: 7.8, color: REPORT_LINK },

  acroCol: { flex: 1 },
  acroRow: { flexDirection: "row", fontSize: 8, paddingVertical: 1.4, borderBottomWidth: 0.4, borderBottomColor: "#aaa" },
});

const DAY_FMT = (day: string) => {
  const [y, m, d] = day.split("-");
  return `${d}/${m}/${y}`;
};

function Footer({ title, period }: { title: string; period: string }) {
  return (
    <View style={styles.footer} fixed>
      <Text>
        {title} | {period}
      </Text>
      <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
    </View>
  );
}

export function PeriodReportDocument(props: PeriodPdfProps) {
  const { kind, from, to, events, client, withSources, logo, coverPhoto } = props;
  const title = PERIOD_TITLE[kind];
  const period = periodLabel({ from, to });
  const items = events.map((e) => e.item);
  const dayOf = new Map(events.map((e) => [e.item, e.day]));
  const { sections, numbered } = orderReportEvents(items);
  const mapped = numbered.map(({ number, item }) => ({ number, item, dateLabel: DAY_FMT(dayOf.get(item) ?? from) }));
  const mapPages = chunkForCalloutMaps(mapped, 700);

  // Summary figures.
  const byRegion = sections.map((s) => ({ region: s.region, count: s.events.length }));
  const typeCounts = new Map<string, number>();
  for (const item of items) {
    if (!item.classification || item.classification === "GENERAL") continue;
    typeCounts.set(item.classification, (typeCounts.get(item.classification) ?? 0) + 1);
  }
  const topTypes = [...typeCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const severity = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  for (const item of items) if (item.severity) severity[item.severity] += 1;

  const aor = client?.aorGovernorates ?? [];
  const aorEvents = numbered.filter(({ item }) => placesOf(item).some((p) => p.governorate && aor.includes(p.governorate)));

  const sectionsList = [
    "Executive Summary",
    "Events - Map",
    "Events by Area",
    "Area of Operations",
    "Threat Levels",
    "Emergency Numbers",
    "Acronyms",
  ];
  const H = (n: number) => `${n}.0 ${sectionsList[n - 1].toUpperCase()}`;

  const matrixGroups = REGION_GROUPS.map((group) => ({
    group,
    rows: GOVERNORATES.filter((g) => g.group === group)
      .map(({ key }) => props.governorates.find((row) => row.governorate === key))
      .filter((row): row is GovernorateRiskEntry => Boolean(row)),
  })).filter((g) => g.rows.length > 0);

  const threatRows: [string, ThreatLevel | null][] = [
    ["Kurdistan Region of Iraq", props.kurdistanThreat],
    ...(kind === "CUSTOM" ? ([["North Iraq", props.northThreat]] as [string, ThreatLevel | null][]) : []),
    ["Iraq Wide", props.iraqThreat],
  ];

  return (
    <Document title={`${title} — ${period}`} author="Harekar For Private Guarding">
      {/* ---- cover ---- */}
      <Page size="A4" style={styles.cover}>
        <View style={styles.logoShadow} />
        <View style={styles.logoCard}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
          <Image src={logo} style={styles.logoImage} />
        </View>
        {client?.logo && (
          <View style={styles.clientLogoBox}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
            <Image src={client.logo} style={styles.clientLogo} />
          </View>
        )}
        <View style={styles.coverTitleBlock}>
          <Text style={styles.coverTitle}>{title}</Text>
          {client && <Text style={styles.coverLine}>{client.name}{client.aorName ? ` — ${client.aorName}` : ""}</Text>}
          <Text style={styles.coverLine}>Harekar For Private Guarding</Text>
          <Text style={styles.coverLine}>Reporting Period: {period}</Text>
        </View>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
        <Image src={coverPhoto} style={styles.coverPhoto} />
        <View style={styles.coverPosture}>
          {threatRows.map(([label, level]) => (
            <Text key={label} style={styles.postureLine}>
              {label.toUpperCase()} THREAT LEVEL: <Text style={styles.bold}>{level ? THREAT_LABEL[level] : "—"}</Text>
            </Text>
          ))}
        </View>
      </Page>

      {/* ---- contents ---- */}
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>TABLE OF CONTENTS</Text>
        {sectionsList.map((name, i) => (
          <View key={name} style={styles.tocRow}>
            <Text style={styles.tocNo}>{i + 1}.0</Text>
            <Text>{name}</Text>
          </View>
        ))}
        <Footer title={title} period={period} />
      </Page>

      {/* ---- 1.0 summary ---- */}
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{H(1)}</Text>
        <Text style={styles.p}>
          During the reporting period ({period}), Harekar recorded {items.length} event{items.length === 1 ? "" : "s"}
          {byRegion.length > 0 ? ": " : "."}
          {byRegion.map((r, i) => `${r.count} in ${REPORT_REGION_HEADING[r.region]}${i < byRegion.length - 1 ? ", " : "."}`).join("")}
        </Text>
        {topTypes.length > 0 && (
          <Text style={styles.p}>
            The most reported event types were {topTypes.map(([t, n]) => `${CLASSIFICATION_LABEL[t as keyof typeof CLASSIFICATION_LABEL] ?? t} (${n})`).join(", ")}.
          </Text>
        )}
        <Text style={styles.p}>
          By severity: {severity.HIGH} high, {severity.MEDIUM} medium and {severity.LOW} low.
        </Text>
        <Text style={styles.p}>
          Threat levels at the end of the period:{" "}
          {threatRows.map(([label, level]) => `${label} ${level ? THREAT_LABEL[level] : "—"}`).join("; ")}.
        </Text>
        <Footer title={title} period={period} />
      </Page>

      {/* ---- 2.0 events map ---- */}
      {(mapPages.length > 0 ? mapPages : [[]]).map((chunk, i) => (
        <Page key={`map-${i}`} size="A4" style={styles.page}>
          <Text style={styles.h1}>
            {H(2)}
            {mapPages.length > 1 ? ` (${i + 1}/${mapPages.length})` : ""}
          </Text>
          {chunk.length > 0 ? (
            <CalloutMap events={chunk} width={539} height={700} />
          ) : (
            <Text style={styles.p}>No events with a location in this period.</Text>
          )}
          <Footer title={title} period={period} />
        </Page>
      ))}

      {/* ---- 3.0 events by area ---- */}
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{H(3)}</Text>
        {sections.length === 0 && <Text style={styles.p}>No events were recorded in this period.</Text>}
        <View style={reportStyles.table}>
          {sections.map(({ region, events: regionEvents }) => (
            <View key={region}>
              <HeadRow>{REPORT_REGION_HEADING[region]}</HeadRow>
              {regionEvents.map(({ item, number }) => {
                const meta = [locationLine(item), item.classification ? CLASSIFICATION_LABEL[item.classification] : null]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <Row key={number} label={DAY_FMT(dayOf.get(item) ?? from).slice(0, 5)}>
                    <View wrap={false}>
                      <Text style={styles.eventTitle}>
                        {number}. {item.title}
                      </Text>
                      {meta && <Text style={styles.eventMeta}>{meta}</Text>}
                      <Text style={styles.eventBody}>{item.body}</Text>
                      {withSources && item.url && (
                        <Link src={item.url} style={styles.eventUrl}>
                          {item.url}
                        </Link>
                      )}
                    </View>
                  </Row>
                );
              })}
            </View>
          ))}
          <Row label="">
            <Contact />
          </Row>
        </View>
        <Footer title={title} period={period} />
      </Page>

      {/* ---- 4.0 area of operations ---- */}
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{H(4)}</Text>
        {client ? (
          <>
            <Text style={styles.h2}>{client.aorName || client.name}</Text>
            <View style={{ borderWidth: 0.9, borderColor: REPORT_INK, width: 302, marginBottom: 8 }}>
              <AorMap governorates={aor} items={aorEvents.map((e) => e.item)} />
            </View>
            <Text style={styles.p}>
              {aorEvents.length} of the period&apos;s events were inside the area of operations.
            </Text>
            {aorEvents.map(({ item, number }) => (
              <Text key={number} style={styles.p}>
                {number}. {item.title} ({DAY_FMT(dayOf.get(item) ?? from)}, {locationLine(item)})
              </Text>
            ))}
          </>
        ) : (
          <Text style={styles.p}>No client was chosen for this export, so no area of operations is shown.</Text>
        )}
        <Footer title={title} period={period} />
      </Page>

      {/* ---- 5.0 threat levels ---- */}
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{H(5)}</Text>
        <View style={styles.table}>
          {threatRows.map(([label, level]) => (
            <View key={label} style={styles.tr}>
              <Text style={[styles.th, { width: "60%" }]}>{label}</Text>
              <Text style={[styles.td, { width: "40%", fontWeight: "bold" }]}>{level ? THREAT_LABEL[level] : "—"}</Text>
            </View>
          ))}
        </View>
        {matrixGroups.length > 0 && (
          <>
            <Text style={styles.h2}>Governorate risk (latest report in the period)</Text>
            {matrixGroups.map(({ group, rows }) => (
              <View key={group} wrap={false} style={{ marginBottom: 6 }}>
                <Text style={reportStyles.matrixGroup}>{REGION_GROUP_LABEL[group]}</Text>
                {rows.map((row) => (
                  <View key={row.governorate} style={reportStyles.matrixRow}>
                    <Text style={reportStyles.colGov}>{GOVERNORATE_LABEL[row.governorate]}</Text>
                    <Text style={reportStyles.colRisk}>{THREAT_LABEL[row.risk]}</Text>
                    <Text style={reportStyles.colTrend}>{TREND_LABEL[row.trend]}</Text>
                    <Text style={reportStyles.colDriver}>{row.driver}</Text>
                  </View>
                ))}
              </View>
            ))}
          </>
        )}
        <Footer title={title} period={period} />
      </Page>

      {/* ---- 6.0 emergency numbers, 7.0 acronyms ---- */}
      <Page size="A4" style={styles.page}>
        <Text style={styles.h1}>{H(6)}</Text>
        <View style={styles.table}>
          {[
            ["Harekar Security Operations", "07504457862 – 07504580092"],
            ...(client ? [[`${client.name} — emergency`, client.emergencyNumbers || "—"]] : []),
            ["Police", "104"],
            ["Ambulance", "122"],
            ["Civil Defence / Fire", "115"],
          ].map(([label, number]) => (
            <View key={label} style={styles.tr}>
              <Text style={[styles.th, { width: "60%" }]}>{label}</Text>
              <Text style={[styles.td, { width: "40%" }]}>{number}</Text>
            </View>
          ))}
        </View>
        <Text style={[styles.h1, { marginTop: 18 }]}>{H(7)}</Text>
        <View style={{ flexDirection: "row", gap: 10 }}>
          {ACRONYM_COLUMNS.map((column, i) => (
            <View key={i} style={styles.acroCol}>
              {column.map((entry) => (
                <View key={entry.term} style={styles.acroRow}>
                  <Text style={styles.bold}>{entry.term}</Text>
                  <Text> - {entry.definition}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
        <Footer title={title} period={period} />
      </Page>
    </Document>
  );
}

