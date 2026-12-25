import type { ReactNode } from "react";
import { Document, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { rtlAlign } from "./rtl";
import { acronymColumns, DEFAULT_ACRONYMS, sortAcronyms, type Acronym } from "./acronyms";
import { EventMap } from "./event-map";
import { RichText, hasRichContent } from "./rich-pdf";
import { AbsoluteElements, FlowElements, MapSvg, storyAnchorsOn, type ElementContext, type PrintElement } from "./elements-pdf";
import { tint } from "@/lib/report-map-geometry";
import { placesOf } from "@/lib/report-geo";
import { MATRIX_GROUPS, defaultCoverBoxes, type CoverBoxes, type CustomPage } from "@/lib/report-design";
import type { GovernorateKey } from "@/lib/report-shape";
import { orderReportEvents } from "@/lib/report-order";
import { SECTION_GAP, flowGroups } from "@/lib/report-flow";
import { GOVERNORATE_LABEL, REPORT_REGION_HEADING } from "./report-labels";
import {
  THREAT_LEVELS,
  type GovernorateRiskEntry,
  type RegionGroup,
  type ReportNewsItem,
  type RiskTrend,
  type ThreatLevel,
} from "@/lib/report-shape";

/**
 * The Daily Security Report PDF, laid out to match Harekar's own Word
 * template (the sample reports the client sent): the cover with the logo
 * card, posture block, Erbil Citadel photo, acronym grid and emergency
 * numbers; then the body as one bordered table — a lavender heading row, a
 * grey "Date:"/"Title:" column and green content cells — ending in the
 * contact block.
 *
 * The parts the client's written spec adds (the five sections, "Short
 * Summaries of Major Events in Kurdistan", the event map, the governorate
 * matrix) are set in the same table style, as further lavender heading rows.
 *
 * Colours are the template's own, read from the sample PDFs. The font is
 * Caladea, which is metric-compatible with the template's Cambria (Cambria
 * itself is not licensed for embedding here) — see `render-report-pdf.ts`.
 *
 * This module only lays out approved text; it makes no editorial decisions.
 */

export type ReportPdfItem = ReportNewsItem;

export type ReportPdfProps = {
  /** The report day (UTC midnight). */
  date: Date;
  /** `2 November 2026`, for the map page. */
  dateLabel: string;
  kurdistanThreat: ThreatLevel;
  iraqThreat: ThreatLevel;
  politicalKurdistan: string | null;
  politicalIraq: string | null;
  weather: string | null;
  /** The analyst's overview, printed ahead of the events when written. */
  executiveSummary: string | null;
  items: ReportPdfItem[];
  governorates: GovernorateRiskEntry[];
  /** The "with sources" version prints each event's source link. */
  withSources: boolean;
  /** Raw image bytes, read from disk by the caller — see `render-report-pdf.ts`. */
  logo: Buffer;
  /** Null: the design has no cover photo. */
  coverPhoto: Buffer | null;
  /** Where the logos and photo sit on the cover (the design's, else the usual places). */
  boxes?: CoverBoxes;
  /** The white card and shadow behind the logo (off for a white logo on a dark place). */
  logoCard?: boolean;
  /** A client's logo for the cover, when the download asked for one. */
  clientLogo?: Buffer | null;
  /** The acronyms to print (A–Z), from the website's list; none hides the table. */
  acronyms?: readonly Acronym[];
  /** The cover's emergency strip, from Report settings. */
  emergency?: string;
  emergencyEmail?: string;
  /* ---- the report editor (client brief, 22 Dec 2026) ---- */
  /** Cover title lines ("\n" between); the reporting-period line is added below. */
  coverTitle?: string;
  /** The executive summary as formatted in the editor. */
  summaryHtml?: string | null;
  /** The pages after the cover, in order: "ACRONYMS" (on the cover), "STORIES", "MAP", "MATRIX", "page:<id>". */
  pages?: string[];
  customPages?: CustomPage[];
  hiddenGovernorates?: GovernorateKey[];
  /** The contact block under the stories; lines, an @ line is an email. */
  contactBlock?: string;
  elements?: PrintElement[];
  elementContext?: ElementContext;
};

/* ---- the template's palette (from the sample PDFs) ------------------------ */
const GREEN = "#eaf1dd";
const LAVENDER = "#e5dfec";
const GREY = "#f2f2f2";
const LINK = "#1f5080";
const INK = "#000000";
const SHADOW = "#cfcfcf";

/** Caladea, with Noto Naskh Arabic for Arabic and Kurdish letters (registered in render-report-pdf). */
const FONT = ["Caladea", "NotoNaskhArabic"];

const THREAT_LABEL: Record<ThreatLevel, string> = {
  LOW: "LOW",
  MODERATE: "MODERATE",
  HIGH: "HIGH",
  CRITICAL: "CRITICAL",
};

const REGION_GROUP_LABEL: Record<RegionGroup, string> = {
  BAGHDAD: "Baghdad",
  CENTRAL: "Central Iraq",
  SOUTHERN: "Southern Iraq",
  BASRA: "Basra",
  NORTHERN: "Northern Iraq",
  KURDISTAN_REGION: "Kurdistan Region of Iraq",
};

const TREND_LABEL: Record<RiskTrend, string> = { RISING: "Rising", STABLE: "Stable", EASING: "Falling" };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n: number) => String(n).padStart(2, "0");
/** "November 02.2026." — the template's reporting-period style. */
const periodLabel = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${pad(d.getUTCDate())}.${d.getUTCFullYear()}.`;
/** "02/11/2026." — the template's Date: cell. */
const dayLabel = (d: Date) => `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}.`;

const styles = StyleSheet.create({
  /* cover */
  cover: { fontFamily: FONT, color: INK, position: "relative" },
  logoShadow: { position: "absolute", left: 192, top: 10, width: 200, height: 78, backgroundColor: SHADOW },
  logoCard: {
    position: "absolute",
    left: 188,
    top: 6,
    width: 200,
    height: 78,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  logoImage: { width: 176, height: 68, objectFit: "contain" },
  /* The client's logo, top right of the cover, level with Harekar's card. */
  clientLogoBox: {
    position: "absolute",
    left: 430,
    top: 10,
    width: 140,
    height: 70,
    alignItems: "center",
    justifyContent: "center",
  },
  clientLogoImage: { maxWidth: 140, maxHeight: 70, objectFit: "contain" },
  titleBlock: { position: "absolute", left: 37, top: 92, width: 270 },
  coverTitle: { fontSize: 13, lineHeight: 1.3 },
  postureBlock: { position: "absolute", left: 28, top: 158, width: 280 },
  postureHeading: { fontSize: 10, fontWeight: "bold", textDecoration: "underline", marginTop: 13, marginBottom: 8 },
  postureLine: { fontSize: 10, marginBottom: 12 },
  bold: { fontWeight: "bold" },
  photoShadow: { position: "absolute", left: 319, top: 99, width: 252, height: 239, backgroundColor: SHADOW },
  photo: { position: "absolute", left: 315, top: 95, width: 252, height: 239, objectFit: "cover" },
  rule: { position: "absolute", left: 34, top: 344, width: 529, borderBottomWidth: 1.3, borderBottomColor: INK },
  acronymTitle: { position: "absolute", left: 32, top: 361, fontSize: 10, fontWeight: "bold" },
  acronymTable: {
    position: "absolute",
    left: 30,
    top: 380,
    width: 554,
    flexDirection: "row",
    borderWidth: 0.75,
    borderColor: INK,
  },
  acronymCol: { borderRightWidth: 0.75, borderRightColor: INK },
  acronymRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: INK,
    paddingVertical: 1.4,
    paddingHorizontal: 3,
  },
  acronymTerm: { fontSize: 7.2, fontWeight: "bold" },
  acronymDef: { fontSize: 7.2, color: "#404040" },
  emergency: { position: "absolute", left: 424, top: 690, fontFamily: "Times-Roman" },
  emergencyLine: { fontSize: 10.5, lineHeight: 1.25 },
  emergencyEmail: { fontSize: 10.5, color: LINK },

  /* body table */
  body: { fontFamily: FONT, color: INK, paddingTop: 14, paddingBottom: 18, paddingHorizontal: 14 },
  table: { borderTopWidth: 0.75, borderLeftWidth: 0.75, borderRightWidth: 0.75, borderColor: INK },
  headRow: {
    backgroundColor: LAVENDER,
    borderBottomWidth: 0.75,
    borderBottomColor: INK,
    paddingVertical: 3,
  },
  // #000001, not INK: looks the same, but lets Report settings colour heading text on its own (`report-look.ts`).
  headText: { fontSize: 11.5, fontWeight: "bold", textAlign: "center", color: "#000001" },
  row: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: INK },
  labelCell: {
    width: 38,
    backgroundColor: GREY,
    borderRightWidth: 0.75,
    borderRightColor: INK,
    paddingTop: 4,
    paddingLeft: 3,
  },
  labelText: { fontSize: 8.5, fontWeight: "bold" },
  contentCell: { flex: 1, backgroundColor: GREEN, paddingTop: 4, paddingBottom: 6, paddingHorizontal: 6 },
  dateText: { fontSize: 10, fontWeight: "bold" },
  item: { marginBottom: 9 },
  itemTitle: { fontSize: 9.6, fontWeight: "bold", marginBottom: 1 },
  itemMeta: { fontSize: 7.8, fontStyle: "italic", color: "#4a442a", marginBottom: 1.5 },
  itemBody: { fontSize: 8.4, lineHeight: 1.22, textAlign: "justify" },
  itemUrl: { fontSize: 8, color: LINK, marginTop: 1 },
  bulletRow: { flexDirection: "row", marginBottom: 4 },
  bullet: { fontSize: 8.4, width: 10 },
  bulletText: { fontSize: 8.4, lineHeight: 1.22, flex: 1, textAlign: "justify" },
  summaryText: { fontSize: 8.6, lineHeight: 1.25, textAlign: "justify", marginBottom: 4 },
  contact: { marginTop: 16 },
  contactLine: { fontSize: 11, fontWeight: "bold", lineHeight: 1.25 },
  contactEmail: { fontSize: 11, fontWeight: "bold", color: LINK },

  /* matrix */
  matrixGroup: { fontSize: 8.5, fontWeight: "bold", marginTop: 6, marginBottom: 2 },
  matrixHead: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: INK, paddingBottom: 2 },
  matrixHeadCell: { fontSize: 7.4, fontWeight: "bold" },
  matrixRow: { flexDirection: "row", borderBottomWidth: 0.4, borderBottomColor: "#9a9a9a", paddingVertical: 2 },
  colGov: { width: "20%", fontSize: 8, fontWeight: "bold" },
  colRisk: { width: "14%", fontSize: 8, fontWeight: "bold" },
  colTrend: { width: "13%", fontSize: 8 },
  colDriver: { width: "53%", fontSize: 7.8, lineHeight: 1.2 },
});

/* ---- table building blocks ---------------------------------------------------- */

function HeadRow({ children, ahead = 60 }: { children: string; ahead?: number }) {
  return (
    <View style={styles.headRow} wrap={false} minPresenceAhead={ahead}>
      <Text style={styles.headText}>{children}</Text>
    </View>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.labelCell}>
        <Text style={styles.labelText}>{label}</Text>
      </View>
      <View style={styles.contentCell}>{children}</View>
    </View>
  );
}

function Contact({ text }: { text?: string }) {
  if (text !== undefined) {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    return (
      <View style={styles.contact} wrap={false}>
        {lines.map((line, i) =>
          line.includes("@") ? (
            <Text key={i} style={styles.contactLine}>
              Email: <Text style={styles.contactEmail}>{line.replace(/^email:\s*/i, "")}</Text>
            </Text>
          ) : (
            <Text key={i} style={styles.contactLine}>
              {line}
            </Text>
          ),
        )}
      </View>
    );
  }
  return (
    <View style={styles.contact} wrap={false}>
      <Text style={styles.contactLine}>Harekar For Private Guarding</Text>
      <Text style={styles.contactLine}>Contact Information</Text>
      <Text style={styles.contactLine}>Dream City 100m road</Text>
      <Text style={styles.contactLine}>Erbil, Kurdistan Region of Iraq</Text>
      <Text style={styles.contactLine}>Phone Iraq +964 750 445 7862 - +964 750 4580092</Text>
      <Text style={styles.contactLine}>
        Email: <Text style={styles.contactEmail}>operationsmanager@harekargroup.com</Text>
      </Text>
    </View>
  );
}

export function ReportDocument({
  date,
  dateLabel,
  kurdistanThreat,
  iraqThreat,
  politicalKurdistan,
  politicalIraq,
  weather,
  executiveSummary,
  items,
  governorates,
  withSources,
  logo,
  coverPhoto,
  clientLogo,
  boxes = defaultCoverBoxes("DAILY", "classic"),
  logoCard = true,
  acronyms = sortAcronyms(DEFAULT_ACRONYMS),
  emergency = "07504457862 – 07504580092",
  emergencyEmail = "operations@harekargroup.com",
  coverTitle = "Daily Security Report Update - Kurdistan\nHarekar For Private Guarding",
  summaryHtml,
  pages = ["ACRONYMS", "STORIES", "MAP", "MATRIX"],
  customPages = [],
  hiddenGovernorates = [],
  contactBlock,
  elements = [],
  elementContext,
}: ReportPdfProps) {
  const ctx: ElementContext = elementContext ?? {
    accent: "#c9a227",
    dark: "#1c2430",
    ink: INK,
    font: FONT,
    events: [],
    risk: {},
    threatColors: { LOW: "#2e7d32", MODERATE: "#e0b100", HIGH: "#d9480f", CRITICAL: "#8b0000" },
  };
  // The content cell's text width on the table pages, for inserted elements.
  const CELL_W = 503;
  const flow = (page: string, anchor: string) => (
    <FlowElements elements={elements} page={page} anchor={anchor} ctx={ctx} textWidth={CELL_W} />
  );
  // Sections, printed order and numbering are shared with the portal and the
  // event map — see `orderReportEvents`.
  const { sections, numbered } = orderReportEvents(items);
  // The cover has room for 24 rows of acronyms above the emergency strip; a
  // longer list prints smaller rather than running into it.
  const acronymColumnsOnCover = pages.includes("ACRONYMS") ? acronymColumns(acronyms, Math.min(3, acronyms.length)) : [];
  const acronymRows = Math.max(0, ...acronymColumnsOnCover.map((column) => column.length));
  const acronymScale = acronymRows > 24 ? 24 / acronymRows : 1;
  const hasMap = numbered.some(({ item }) => item.governorate || item.latitude != null);

  const hiddenRows = new Set(hiddenGovernorates);
  // The five groups of the brief (Basra with the South); hidden rows are left out.
  const governorateByGroup = MATRIX_GROUPS.map((group) => ({
    group: group.label,
    rows: group.governorates
      .filter((key) => !hiddenRows.has(key))
      .map((key) => governorates.find((row) => row.governorate === key))
      .filter((row): row is GovernorateRiskEntry => Boolean(row)),
  })).filter((group) => group.rows.length > 0);

  return (
    <Document
      title={`Daily Security Report — ${dateLabel}`}
      author="Harekar For Private Guarding"
    >
      {/* ---- cover ------------------------------------------------------- */}
      <Page size="A4" style={styles.cover}>
        {logoCard && <View style={[styles.logoShadow, { left: boxes.harekar.x + 4, top: boxes.harekar.y + 4, width: boxes.harekar.w, height: boxes.harekar.h }]} />}
        <View style={[styles.logoCard, { left: boxes.harekar.x, top: boxes.harekar.y, width: boxes.harekar.w, height: boxes.harekar.h }, logoCard ? {} : { backgroundColor: "transparent" }]}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img>; it has no alt prop */}
          <Image src={logo} style={[styles.logoImage, { width: boxes.harekar.w - 24, height: boxes.harekar.h - 10 }]} />
        </View>

        {clientLogo && boxes.client && (
          <View style={[styles.clientLogoBox, { left: boxes.client.x, top: boxes.client.y, width: boxes.client.w, height: boxes.client.h }]}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img>; it has no alt prop */}
            <Image src={clientLogo} style={[styles.clientLogoImage, { maxWidth: boxes.client.w, maxHeight: boxes.client.h }]} />
          </View>
        )}

        <View style={styles.titleBlock}>
          {coverTitle
            .split("\n")
            .filter((line) => line.trim())
            .map((line, i) => (
              <Text key={i} style={styles.coverTitle}>
                {line}
              </Text>
            ))}
          <Text style={styles.coverTitle}>Reporting Period: {periodLabel(date)}</Text>
        </View>

        <View style={styles.postureBlock}>
          <Text style={styles.postureHeading}>SECURITY HIGHLIGHTED</Text>
          <Text style={styles.postureLine}>
            KURDISTAN THREAT LEVEL: <Text style={styles.bold}>{THREAT_LABEL[kurdistanThreat]}</Text>
          </Text>
          <Text style={styles.postureLine}>
            IRAQ WIDE THREAT LEVEL: <Text style={styles.bold}>{THREAT_LABEL[iraqThreat]}</Text>
          </Text>
          <Text style={styles.postureHeading}>POLITICAL HIGHLIGHTED:</Text>
          <Text style={styles.postureLine}>
            POLITICAL SITUATION KURDISTAN:{" "}
            <Text style={styles.bold}>{(politicalKurdistan || "—").toUpperCase()}</Text>
          </Text>
          <Text style={styles.postureLine}>
            POLITICAL SITUATION IRAQ WIDE:{" "}
            <Text style={styles.bold}>{(politicalIraq || "—").toUpperCase()}</Text>
          </Text>
          <Text style={styles.postureHeading}>
            WEATHER CONDITIONS: {weather ? <Text style={{ textDecoration: "none", fontWeight: "normal" }}>{weather}</Text> : null}
          </Text>
        </View>

        {coverPhoto && (
          <>
            <View style={[styles.photoShadow, { left: boxes.photo.x + 4, top: boxes.photo.y + 4, width: boxes.photo.w, height: boxes.photo.h }]} />
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img>; it has no alt prop */}
            <Image src={coverPhoto} style={[styles.photo, { left: boxes.photo.x, top: boxes.photo.y, width: boxes.photo.w, height: boxes.photo.h }]} />
          </>
        )}

        <View style={styles.rule} />
        {acronymColumnsOnCover.length > 0 && <Text style={styles.acronymTitle}>ACRONYMS</Text>}
        {acronymColumnsOnCover.length > 0 && (
          <View style={styles.acronymTable}>
            {acronymColumnsOnCover.map((column, i) => (
              <View
                key={i}
                style={[
                  styles.acronymCol,
                  { width: acronymColumnsOnCover.length === 3 ? ["32.5%", "30.2%", "37.3%"][i] : `${100 / acronymColumnsOnCover.length}%` },
                  i === acronymColumnsOnCover.length - 1 ? { borderRightWidth: 0 } : {},
                ]}
              >
                {column.map((entry, j) => (
                  <View
                    key={entry.term + j}
                    style={[
                      styles.acronymRow,
                      { paddingVertical: 1.4 * acronymScale },
                      j === column.length - 1 ? { borderBottomWidth: 0 } : {},
                    ]}
                  >
                    <Text style={[styles.acronymTerm, { fontSize: 7.2 * acronymScale }]}>{entry.term}</Text>
                    <Text style={[styles.acronymDef, { fontSize: 7.2 * acronymScale }]}> - {entry.definition}</Text>
                  </View>
                ))}
              </View>
            ))}
          </View>
        )}

        <View style={styles.emergency}>
          <Text style={styles.emergencyLine}>SECURITY EMERGENCY #</Text>
          {emergency.trim() && <Text style={styles.emergencyLine}>{emergency}</Text>}
          {emergencyEmail
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line, i) => (
              <Text key={i} style={styles.emergencyEmail}>
                {line}
              </Text>
            ))}
        </View>
        <AbsoluteElements elements={elements} page="COVER" ctx={ctx} />
      </Page>

      {/* The stories, map and matrix run on from each other: no half-empty pages.
          The acronyms print on the cover, not as a page. */}
      {flowGroups(pages.filter((key) => key !== "ACRONYMS"), () => false).map((group) => {
        if (!group.flow) return renderPage(group.keys[0]);
        const parts = group.keys.map((key) => ({ key, body: section(key) })).filter((part) => part.body);
        if (parts.length === 0) return null;
        return (
          <Page key={group.keys.join("+")} size="A4" style={styles.body}>
            {parts.map((part, i) => (
              <View key={part.key} style={i > 0 ? { marginTop: SECTION_GAP } : undefined}>
                {part.body}
              </View>
            ))}
          </Page>
        );
      })}
    </Document>
  );

  function section(key: string) {
    switch (key) {
      case "STORIES":
        return storiesSection();
      case "MAP":
        return mapSection();
      case "MATRIX":
        return matrixSection();
      default:
        return null;
    }
  }

  function renderPage(pageKey: string) {
    if (pageKey.startsWith("page:")) {
      const custom = customPages.find((p) => `page:${p.id}` === pageKey);
      return (
        <Page key={pageKey} size="A4" style={styles.cover}>
          {custom?.title ? (
            <View style={{ position: "absolute", left: 14, right: 14, top: 14, borderWidth: 0.75, borderColor: INK }}>
              <HeadRow>{custom.title}</HeadRow>
            </View>
          ) : null}
          <AbsoluteElements elements={elements} page={pageKey} ctx={ctx} />
        </Page>
      );
    }
    return null;
  }

  function storiesSection() {
    const anchors = storyAnchorsOn(elements, "STORIES");
    return (
        <View style={styles.table}>
          <Row label="Date:">
            <Text style={styles.dateText}>{dayLabel(date)}</Text>
          </Row>

          {executiveSummary?.trim() && (
            <Row label="Summary:">
              {hasRichContent(summaryHtml) ? (
                <RichText html={summaryHtml} style={styles.summaryText} gap={4} />
              ) : (
                executiveSummary
                  .trim()
                  .split(/\n\s*\n/)
                  .map((paragraph, i) => (
                    <Text key={i} style={styles.summaryText}>
                      {paragraph.trim()}
                    </Text>
                  ))
              )}
            </Row>
          )}

          {elements.some((e) => e.page === "STORIES" && e.anchor === "start") && <Row label="">{flow("STORIES", "start")}</Row>}

          {/* Only the three region titles, as the client asked (28 Nov 2026). */}
          {sections.map(({ region, events }, s) => (
            <View key={region}>
              <HeadRow>{REPORT_REGION_HEADING[region]}</HeadRow>
              <Row label={s === 0 ? "Title:" : ""}>
                {events.map(({ item, number }) => (
                  <View key={number}>
                    <View style={styles.item} wrap={false}>
                      <Text style={[styles.itemTitle, rtlAlign(item.title)]}>
                        {number}. {item.title}
                      </Text>
                      {hasRichContent(item.bodyHtml) ? (
                        <RichText html={item.bodyHtml} style={styles.itemBody} gap={2} />
                      ) : (
                        <Text style={[styles.itemBody, rtlAlign(item.body)]}>{item.body}</Text>
                      )}
                      {withSources && item.url && (
                        <Link src={item.url} style={styles.itemUrl}>
                          {item.url}
                        </Link>
                      )}
                    </View>
                    {anchors.has(number) ? flow("STORIES", `story:${number}`) : null}
                  </View>
                ))}
              </Row>
            </View>
          ))}

          <Row label="">
            {flow("STORIES", "end")}
            <Contact text={contactBlock} />
          </Row>
        </View>
    );
  }

  function mapSection() {
    if (numbered.length === 0) return null;
    // The brief: governorates coloured from the risk matrix, and how many stories could be placed.
    const located = numbered.filter(({ item }) => placesOf(item).some((p) => p.governorate || (p.latitude != null && p.longitude != null))).length;
    const fills = Object.fromEntries(
      Object.entries(ctx.risk).map(([key, level]) => [key, tint(ctx.threatColors[level as ThreatLevel], 0.45)]),
    );
    return (
        <View style={styles.table}>
          {/* Keeps the heading with the map: the map itself never splits. */}
          <HeadRow ahead={hasMap ? 400 : 420}>Daily Event Map</HeadRow>
          <Row label="Date:">
            <Text style={styles.dateText}>{dayLabel(date)}</Text>
          </Row>
          <Row label="">
            <Text style={{ fontSize: 9, fontWeight: "bold", marginBottom: 4 }}>
              {located} of {numbered.length} {numbered.length === 1 ? "story has" : "stories have"} a location
            </Text>
            {flow("MAP", "start")}
            <View style={{ backgroundColor: "#ffffff", padding: 4 }}>
              {/* Sized to the table's content cell, not the full page width. */}
              {hasMap ? (
                <EventMap events={numbered} width={494} fills={fills} />
              ) : (
                <MapSvg width={494} height={380} focus="iraq" ctx={ctx} />
              )}
              <View style={{ flexDirection: "row", gap: 10, marginTop: 5 }}>
                {THREAT_LEVELS.map((level) => (
                  <View key={level} style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                    <View style={{ width: 12, height: 7, backgroundColor: tint(ctx.threatColors[level], 0.45), borderWidth: 0.4, borderColor: "#a8977a" }} />
                    <Text style={{ fontSize: 7 }}>{THREAT_LABEL[level]} risk</Text>
                  </View>
                ))}
              </View>
            </View>
            {flow("MAP", "end")}
          </Row>
        </View>
    );
  }

  function matrixSection() {
    if (governorateByGroup.length === 0) return null;
    return (
        <View style={styles.table}>
          <HeadRow ahead={110}>Governorate Risk Matrix</HeadRow>
          <Row label="Date:">
            <Text style={styles.dateText}>{dayLabel(date)}</Text>
          </Row>
          <Row label="">
            {flow("MATRIX", "start")}
            {governorateByGroup.map(({ group, rows }) => (
              <View key={group} wrap={false}>
                <Text style={styles.matrixGroup}>{group}</Text>
                <View style={styles.matrixHead}>
                  <Text style={[styles.matrixHeadCell, { width: "20%" }]}>Governorate</Text>
                  <Text style={[styles.matrixHeadCell, { width: "14%" }]}>Risk</Text>
                  <Text style={[styles.matrixHeadCell, { width: "13%" }]}>Trend</Text>
                  <Text style={[styles.matrixHeadCell, { width: "53%" }]}>Driver</Text>
                </View>
                {rows.map((row) => (
                  <View key={row.governorate} style={styles.matrixRow} wrap={false}>
                    <Text style={styles.colGov}>{GOVERNORATE_LABEL[row.governorate]}</Text>
                    <Text style={styles.colRisk}>{THREAT_LABEL[row.risk]}</Text>
                    <Text style={styles.colTrend}>{TREND_LABEL[row.trend]}</Text>
                    <Text style={styles.colDriver}>{row.driver || "—"}</Text>
                  </View>
                ))}
              </View>
            ))}
            {flow("MATRIX", "end")}
          </Row>
        </View>
    );
  }
}

/* Shared with the Short Summaries and the period reports, which reuse the
 * template's table, colours and contact block. */
export {
  styles as reportStyles,
  HeadRow,
  Row,
  Contact,
  dayLabel,
  THREAT_LABEL,
  TREND_LABEL,
  REGION_GROUP_LABEL,
  FONT as REPORT_FONT,
  INK as REPORT_INK,
  LINK as REPORT_LINK,
  SHADOW as REPORT_SHADOW,
};
