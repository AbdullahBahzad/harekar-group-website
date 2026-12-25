import { SECTION_GAP, flowGroups } from "@/lib/report-flow";
import { Fragment, type ReactNode } from "react";
import { Circle, Document, Image, Link, Page, Polygon, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { isRtl, rtlAlign } from "./rtl";
import { iraqBorder } from "@/data/iraq";
import { governorateShapes } from "@/data/iraq-governorates";
import { acronymColumns, DEFAULT_ACRONYMS, sortAcronyms, type Acronym } from "./acronyms";
import { CalloutMap, chunkForCalloutMaps } from "./callout-map";
import { fitBounds, projector, type MappedEvent } from "./event-map";
import { AorMap, type ReportClientInfo } from "./short-summaries-document";
import { REPORT_FONT, REPORT_INK, REPORT_LINK, REPORT_SHADOW, THREAT_LABEL } from "./report-document";
import { RichText, hasRichContent } from "./rich-pdf";
import { AbsoluteElements, FlowElements, storyAnchorsOn, type ElementContext, type PrintElement } from "./elements-pdf";
import type { CoverBoxes, CustomPage } from "@/lib/report-design";
import { orderReportEvents } from "@/lib/report-order";
import { fillAorSummary, type ReportSettings, type SectionKey } from "@/lib/report-settings";
import { placesOf } from "@/lib/report-geo";
import { PERIOD_TITLE, periodFor, periodLabel, type PeriodKind } from "@/lib/report-periods";
import { KURDISTAN_GOVERNORATES } from "@/lib/places";
import {
  THREAT_LEVELS,
  type GovernorateKey,
  type GovernorateRiskEntry,
  type ReportNewsItem,
  type ReportRegion,
  type ThreatLevel,
} from "@/lib/report-shape";

/**
 * The Weekly, Monthly, Yearly and Custom-dates reports, made automatically
 * from the Daily Security Reports saved in the period, laid out as Harekar's
 * own files (sent 29 Nov 2026):
 *
 * - Weekly and Monthly — as "WEEKLY SECURITY REPORT DNO 13–19 Nov 2026" and
 *   "MONTHLY SECURITY REPORT TOYOTA IRAQ ERBIL": gold section bars, the
 *   client's area of operations (AOR) on the cover, nine sections.
 * - Custom dates and Yearly — as the six-week "SECURITY REPORT RISK
 *   ASSESSMENT KALEGRAN 01 September–15 October 2026": blue section titles on
 *   pale-blue bars, the Kurdistan Region's threats in place of an AOR, North
 *   Iraq's threat level, seven sections, and the events map as one small map
 *   per week (per month for a year), three to a landscape page.
 *
 * Every page carries the running title at the top and CONFIDENTIAL /
 * WWW.HAREKARGROUP.COM at the foot, as the originals do.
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
  /** From the latest Daily Security Report in the period. */
  politicalKurdistan: string | null;
  politicalIraq: string | null;
  weather: string | null;
  client: ReportClientInfo | null;
  withSources: boolean;
  logo: Buffer;
  /** Null: the design has no cover photo. */
  coverPhoto: Buffer | null;
  /** Where the design put the cover's logo, client logo and photo (null client = in the contact block). */
  boxes?: CoverBoxes;
  /** The white card and shadow behind the logo (off for a white logo on a dark place). */
  logoCard?: boolean;
  /** Drawn with the Daily report's shapes, colours and text; the sections stay the same. */
  dailyLook?: boolean;
  /** The adjustable wording and sections, from Report settings. */
  settings: ReportSettings;
  /** "Security trends" lines compared with the previous period (`report-trends.ts`). */
  trends?: string[];
  /** The logo in the client's place when the download picked one (null = none); otherwise the client's own. */
  clientLogo?: Buffer | null;
  /** The acronyms to print (A–Z), from the website's list; none drops the page. */
  acronyms?: readonly Acronym[];
  /* ---- the report editor (client brief, 22 Dec 2026) ---- */
  /** Pages in order (section keys and "page:<id>"); default = Report settings' sections. */
  pageOrder?: string[];
  customPages?: CustomPage[];
  /** The report's title on the cover; default = the kind's own. */
  coverTitle?: string;
  elements?: PrintElement[];
  elementContext?: ElementContext;
  /** The editor's executive summary, printed at the top of the Summary page. */
  summary?: string;
  summaryHtml?: string | null;
};

type Theme = {
  bar: string;
  barText: string;
  underline: boolean;
  heading: string;
};
/** Weekly and Monthly: gold bars, dark olive text. */
const GOLD: Theme = { bar: "#ffc000", barText: "#4a442a", underline: false, heading: REPORT_INK };
/** Six-week (custom) and Yearly: pale-blue bars, blue underlined titles. */
// barText #0070c1, not #0070c0: looks the same, but lets Report settings colour bar titles apart
// from the blue headings on the white page (`report-look.ts`).
const BLUE: Theme = { bar: "#dbe5f1", barText: "#0070c1", underline: true, heading: "#0070c0" };

const RED = "#ff0000";

/* The Daily report's table (report-document.tsx), for `dailyLook`: the same colours, so
   Report settings' Daily colours change them too (report-look.ts). */
const LAVENDER = "#e5dfec";
const GREY = "#f2f2f2";
const GREEN = "#eaf1dd";
const daily = StyleSheet.create({
  table: { borderTopWidth: 0.75, borderLeftWidth: 0.75, borderRightWidth: 0.75, borderColor: REPORT_INK },
  head: { backgroundColor: LAVENDER, borderBottomWidth: 0.75, borderBottomColor: REPORT_INK, paddingVertical: 3 },
  headText: { fontSize: 11.5, fontWeight: "bold", textAlign: "center", color: "#000001" },
  row: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: REPORT_INK },
  label: { width: 38, backgroundColor: GREY, borderRightWidth: 0.75, borderRightColor: REPORT_INK },
  cell: { flex: 1, backgroundColor: GREEN, paddingTop: 4, paddingBottom: 6, paddingHorizontal: 6 },
  eventTitle: { fontSize: 9.6, fontWeight: "bold", marginBottom: 1 },
  eventBody: { fontSize: 8.4, lineHeight: 1.22, textAlign: "justify" },
  summaryHead: { fontSize: 10, fontWeight: "bold", marginBottom: 4, color: REPORT_INK },
  summaryText: { fontSize: 8.6, lineHeight: 1.25, textAlign: "justify", color: REPORT_INK },
});

/** A Daily-report heading row on its own (above a map page's maps). */
function DailyHead({ title }: { title: string }) {
  return (
    <View style={[daily.table, { borderBottomWidth: 0, marginBottom: 8 }]}>
      <View style={daily.head}>
        <Text style={daily.headText}>{title}</Text>
      </View>
    </View>
  );
}

/** A Daily-report heading row and its content cell (with the grey column beside it). */
function DailySection({ title, children, keep = false }: { title: string; children: ReactNode; keep?: boolean }) {
  // `keep`: a short section (threat table, POCs) moves to the next page whole rather than split.
  return (
    <View style={daily.table} wrap={!keep}>
      <View style={daily.head} wrap={false} minPresenceAhead={60}>
        <Text style={daily.headText}>{title}</Text>
      </View>
      <View style={daily.row}>
        <View style={daily.label} />
        <View style={daily.cell}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { fontFamily: REPORT_FONT, color: REPORT_INK, paddingTop: 52, paddingBottom: 58, paddingHorizontal: 28 },
  landscape: { fontFamily: REPORT_FONT, color: REPORT_INK, paddingTop: 52, paddingBottom: 50, paddingHorizontal: 22 },
  runHead: { position: "absolute", top: 22, left: 20, right: 20, fontSize: 9.5, textAlign: "center" },
  foot: { position: "absolute", bottom: 20, left: 0, right: 0, fontSize: 8.5, textAlign: "center", lineHeight: 1.25 },
  bold: { fontWeight: "bold" },
  rule: { borderBottomWidth: 0.9, borderBottomColor: REPORT_INK },

  // Cover
  logoShadow: { position: "absolute", width: 214, height: 90, backgroundColor: REPORT_SHADOW },
  logoCard: { position: "absolute", width: 214, height: 90, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" },
  logoImage: { width: 196, height: 80, objectFit: "contain" },
  coverTitle: { position: "absolute", right: 28, top: 136, fontSize: 11.5, textAlign: "right" },
  coverLeft: { position: "absolute", left: 22, width: 236 },
  hl: { fontSize: 10.5, fontWeight: "bold", textDecoration: "underline", marginBottom: 10 },
  hlLine: { fontSize: 9.4, marginBottom: 10 },
  coverPhoto: { position: "absolute", left: 270, right: 18, top: 160, height: 222, objectFit: "cover" },
  coverRule: { position: "absolute", left: 0, right: 28, borderBottomWidth: 0.7, borderBottomColor: REPORT_INK },
  aorMapBox: { position: "absolute", left: 270, top: 402, borderWidth: 0.6, borderColor: "#9a917f" },
  clientLogo: { maxWidth: 150, maxHeight: 50, objectFit: "contain", marginBottom: 3 },
  smallLogo: { width: 130, height: 46, objectFit: "contain", marginBottom: 3 },
  contactText: { fontSize: 9.4, lineHeight: 1.3 },
  mail: { fontSize: 9.4, color: REPORT_LINK, textDecoration: "underline", lineHeight: 1.3 },

  // Sections
  barRow: { flexDirection: "row", paddingVertical: 2, paddingHorizontal: 4, marginBottom: 8 },
  barText: { fontSize: 12.5, fontWeight: "bold" },
  tocTitle: { fontSize: 11, marginBottom: 4 },
  tocLine: { fontSize: 11, marginBottom: 7 },
  summaryBlock: { flexDirection: "row", paddingVertical: 14, borderBottomWidth: 0.9, borderBottomColor: REPORT_INK, gap: 14 },
  summaryHead: { fontSize: 11.5, fontWeight: "bold", marginBottom: 10 },
  summaryText: { fontSize: 11.5, fontWeight: "bold", lineHeight: 1.3, textAlign: "justify", color: "#3d3a1e" },
  event: { borderBottomWidth: 0.9, borderBottomColor: REPORT_INK, paddingTop: 8, paddingBottom: 3, marginBottom: 4 },
  eventTitle: { fontSize: 10.2, fontWeight: "bold", marginBottom: 7 },
  eventBody: { fontSize: 9, lineHeight: 1.32, textAlign: "justify" },
  eventUrl: { fontSize: 8, color: REPORT_LINK, marginTop: 2 },
  none: { fontSize: 10, fontStyle: "italic", marginTop: 6 },

  // Threat table
  tTable: { borderTopWidth: 0.9, borderLeftWidth: 0.9, borderColor: REPORT_INK, marginBottom: 14 },
  tRow: { flexDirection: "row" },
  tCell: { borderRightWidth: 0.9, borderBottomWidth: 0.9, borderColor: REPORT_INK, fontSize: 10.5, fontWeight: "bold", textAlign: "center", paddingVertical: 3 },
  pocCol: { flex: 1, paddingHorizontal: 22 },
  pocHead: { fontSize: 10.5, fontWeight: "bold", marginBottom: 4 },

  // Acronyms
  acroTable: { flexDirection: "row", borderTopWidth: 0.6, borderLeftWidth: 0.6, borderColor: REPORT_INK },
  acroCol: { flex: 1, borderRightWidth: 0.6, borderColor: REPORT_INK },
  acroRow: { fontSize: 8.2, paddingHorizontal: 3, paddingVertical: 1.6, borderBottomWidth: 0.6, borderColor: REPORT_INK },
});

const LEVEL_COLOR: Record<ThreatLevel, { bg: string; fg: string }> = {
  LOW: { bg: "#008000", fg: "#ffffff" },
  MODERATE: { bg: "#ffff00", fg: REPORT_INK },
  HIGH: { bg: "#ff0000", fg: "#ffffff" },
  CRITICAL: { bg: "#7f0000", fg: "#ffffff" },
};

const rank = (level: ThreatLevel) => THREAT_LEVELS.indexOf(level);
const highest = (levels: ThreatLevel[]) => (levels.length ? levels.reduce((a, b) => (rank(b) > rank(a) ? b : a)) : null);

/** The season's word for the cover, when the daily reports left it empty. */
function seasonOf(day: string): string {
  const month = Number(day.slice(5, 7));
  if (month >= 11 || month <= 2) return "COLD";
  if (month >= 5 && month <= 9) return "HOT";
  return "SUNNY";
}

const MONTHS = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "13–19 Nov 2026" (weekly), "01_31. OCTOBER 2026" (monthly), "01 SEPTEMBER–15 OCTOBER 2026" (others). */
function coverPeriod(kind: PeriodKind, from: string, to: string): string {
  const [fy, fm, fd] = from.split("-");
  const [ty, tm, td] = to.split("-");
  if (kind === "WEEKLY") {
    return fm === tm ? `${fd}–${td} ${SHORT[+tm - 1]} ${ty}` : `${fd} ${SHORT[+fm - 1]}–${td} ${SHORT[+tm - 1]} ${ty}`;
  }
  if (kind === "MONTHLY") return `${fd}_${td}. ${MONTHS[+tm - 1]} ${ty}`;
  return fy === ty
    ? `${fd} ${MONTHS[+fm - 1]}–${td} ${MONTHS[+tm - 1]} ${ty}`
    : `${fd} ${MONTHS[+fm - 1]} ${fy}–${td} ${MONTHS[+tm - 1]} ${ty}`;
}

function RunHead({ text }: { text: string }) {
  return (
    <Text style={styles.runHead} fixed>
      {text}
    </Text>
  );
}

function Foot({ text }: { text: string }) {
  return (
    <Text style={styles.foot} fixed>
      {text}
    </Text>
  );
}

/** Contact lines; a line with an @ is an email link. */
function Lines({ text }: { text: string }) {
  return (
    <>
      {text
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line, i) =>
          line.includes("@") ? (
            <Link key={i} src={`mailto:${line.toLowerCase()}`} style={styles.mail}>
              {line}
            </Link>
          ) : (
            <Text key={i} style={styles.contactText}>
              {line}
            </Text>
          ),
        )}
    </>
  );
}

function Bar({ theme, children }: { theme: Theme; children: string }) {
  return (
    <View style={[styles.barRow, { backgroundColor: theme.bar }]} minPresenceAhead={60}>
      <Text style={[styles.barText, { color: theme.barText, textDecoration: theme.underline ? "underline" : "none" }]}>{children}</Text>
    </View>
  );
}

function LogoCard({ logo, left, top, width = 214, height = 90, card = true }: { logo: Buffer; left: number; top: number; width?: number; height?: number; card?: boolean }) {
  return (
    <>
      {card && <View style={[styles.logoShadow, { left: left + 4, top: top + 4, width, height }]} />}
      <View style={[styles.logoCard, { left, top, width, height }, card ? {} : { backgroundColor: "transparent" }]}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
        <Image src={logo} style={[styles.logoImage, { width: width - 18, height: height - 10 }]} />
      </View>
    </>
  );
}

const CITIES: { name: string; lng: number; lat: number }[] = [
  { name: "Zakho", lng: 42.68, lat: 37.14 },
  { name: "Duhok", lng: 42.99, lat: 36.87 },
  { name: "Mosul", lng: 43.13, lat: 36.34 },
  { name: "Erbil", lng: 44.01, lat: 36.19 },
  { name: "Kirkuk", lng: 44.39, lat: 35.47 },
  { name: "Sulaymaniyah", lng: 45.43, lat: 35.56 },
  { name: "Baghdad", lng: 44.36, lat: 33.31 },
  { name: "Basra", lng: 47.78, lat: 30.51 },
];
const TAN = ["#e9d6a4", "#dcc28b", "#cfae72", "#e3cb93", "#d6b87c"];

/**
 * The general summary's small maps: the Kurdistan Region in green on Iraq,
 * or all of Iraq's governorates in tan — drawn, in place of the originals'
 * pasted pictures.
 */
function OverviewMap({ mode, width, height }: { mode: "KURDISTAN" | "IRAQ"; width: number; height: number }) {
  const border = iraqBorder.map(([lng, lat]) => ({ lng, lat }));
  const frame =
    mode === "KURDISTAN"
      ? governorateShapes.filter((s) => KURDISTAN_GOVERNORATES.includes(s.key)).flatMap((s) => s.rings.flat()).map(([lng, lat]) => ({ lng, lat }))
      : border;
  const project = projector(fitBounds(frame, width, height), height);
  const pts = (ring: [number, number][]) =>
    ring.map(([lng, lat]) => { const { x, y } = project(lng, lat); return `${x.toFixed(1)},${y.toFixed(1)}`; }).join(" ");
  const cities = CITIES.filter((c) => mode === "KURDISTAN" || ["Mosul", "Baghdad", "Basra"].includes(c.name))
    .map((c) => ({ ...c, ...project(c.lng, c.lat) }))
    .filter(({ x, y }) => x > 4 && x < width - 30 && y > 6 && y < height - 6);
  return (
    <View style={{ width, height, position: "relative", overflow: "hidden", borderWidth: 0.5, borderColor: "#b9b2a3" }}>
      <Svg width={width} height={height}>
        <Rect x={0} y={0} width={width} height={height} fill="#eef0ee" />
        <Polygon points={pts(iraqBorder)} fill="#f8f6f0" stroke="#8d8576" strokeWidth={0.8} />
        {governorateShapes.flatMap((shape, n) =>
          shape.rings.map((ring, i) => {
            const kri = KURDISTAN_GOVERNORATES.includes(shape.key);
            const fill = mode === "KURDISTAN" ? (kri ? "#b5d98a" : "none") : TAN[n % TAN.length];
            return <Polygon key={`${shape.key}-${i}`} points={pts(ring)} fill={fill} stroke={kri && mode === "KURDISTAN" ? "#5d8a32" : "#a8977a"} strokeWidth={0.6} />;
          }),
        )}
        {cities.map((c) => (
          <Circle key={c.name} cx={c.x} cy={c.y} r={1.8} fill={REPORT_INK} />
        ))}
      </Svg>
      {cities.map((c) => (
        <Text key={c.name} style={{ position: "absolute", left: c.x + 3, top: c.y - 4.5, fontSize: 6.5 }}>
          {c.name}
        </Text>
      ))}
      <Text style={{ position: "absolute", right: 6, bottom: 4, fontSize: mode === "IRAQ" ? 12 : 8, fontWeight: "bold", letterSpacing: 1.5, color: "#5b5034" }}>
        {mode === "IRAQ" ? "IRAQ" : "IRAQI KURDISTAN"}
      </Text>
    </View>
  );
}

/** Story text with its web addresses taken out, for a report printed without links. */
function withoutLinks(text: string): string {
  return text
    .replace(/(read the full [^:]*:\s*)?(https?:\/\/|www\.)\S+/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
}

function EventEntry({ item, withSources, look = false }: { item: ReportNewsItem; withSources: boolean; look?: boolean }) {
  // Formatted text prints as formatted, unless links must come out of it.
  const rich = hasRichContent(item.bodyHtml) && (withSources || withoutLinks(item.body) === item.body);
  return (
    <View style={look ? { marginBottom: 9 } : styles.event} wrap={false}>
      <Text style={[look ? daily.eventTitle : styles.eventTitle, rtlAlign(item.title)]}>
        {isRtl(item.title) ? item.title.trim() : item.title.trim().replace(/[.]?$/, ".")}
      </Text>
      {rich ? (
        <RichText html={item.bodyHtml!} style={look ? daily.eventBody : styles.eventBody} gap={2} />
      ) : (
        <Text style={[look ? daily.eventBody : styles.eventBody, rtlAlign(item.body)]}>{withSources ? item.body : withoutLinks(item.body)}</Text>
      )}
      {withSources && item.url && (
        <Link src={item.url} style={styles.eventUrl}>
          {item.url}
        </Link>
      )}
    </View>
  );
}

function LevelCell({ level, width }: { level: ThreatLevel | null; width: string }) {
  const color = level ? LEVEL_COLOR[level] : { bg: "#ffffff", fg: REPORT_INK };
  return (
    <Text style={[styles.tCell, { width, backgroundColor: color.bg, color: color.fg }]}>{level ? THREAT_LABEL[level] : "—"}</Text>
  );
}

export function PeriodReportDocument(props: PeriodPdfProps) {
  const { kind, from, to, events, client, withSources, logo, coverPhoto, settings: cfg } = props;
  const clientLogo = props.clientLogo !== undefined ? props.clientLogo : (client?.logo ?? null);
  const acronymList = props.acronyms ?? sortAcronyms(DEFAULT_ACRONYMS);
  const assessment = kind === "CUSTOM" || kind === "YEARLY" || kind === "SIXMONTH";
  const theme = assessment ? BLUE : GOLD;
  const dl = props.dailyLook === true;
  const title = props.coverTitle?.split("\n")[0]?.trim() || PERIOD_TITLE[kind];
  const elements = props.elements ?? [];
  const ctx: ElementContext = props.elementContext ?? {
    accent: "#c9a227",
    dark: "#1c2430",
    ink: REPORT_INK,
    font: REPORT_FONT,
    events: [],
    risk: {},
    threatColors: { LOW: "#2e7d32", MODERATE: "#e0b100", HIGH: "#d9480f", CRITICAL: "#8b0000" },
  };
  const TEXT_W = 539;
  const flow = (page: string, anchor: string) => <FlowElements elements={elements} page={page} anchor={anchor} ctx={ctx} textWidth={TEXT_W} />;
  const upper = title.toUpperCase();
  const runHead = assessment
    ? `HAREKAR GROUP   ---   ${upper}`
    : `HAREKAR GROUP   ---   ${upper}   ---   AOR - KURDISTAN – IRAQ NORTH – IRAQ WIDE`;
  const code = kind === "WEEKLY" ? "WSR" : kind === "MONTHLY" ? "MSR" : "";
  const periodText = coverPeriod(kind, from, to);

  const items = events.map((e) => e.item);
  const dayOf = new Map(events.map((e) => [e.item, e.day]));
  const { sections, numbered } = orderReportEvents(items);
  const mapped: MappedEvent[] = numbered.map(({ number, item }) => ({ number, item }));
  const byRegion = new Map(sections.map((s) => [s.region, s.events]));

  const aor = client?.aorGovernorates ?? [];
  const aorName = client?.aorName || "Kurdistan Region of Iraq";
  const aorEvents = client ? numbered.filter(({ item }) => placesOf(item).some((p) => p.governorate && aor.includes(p.governorate))) : [];
  const showAor = !assessment && Boolean(client);

  const risk = (keys: GovernorateKey[]) => highest(props.governorates.filter((g) => keys.includes(g.governorate)).map((g) => g.risk));
  const kurdistan = props.kurdistanThreat;
  const north = props.northThreat ?? props.iraqThreat;
  const iraq = props.iraqThreat;
  const political = {
    kurdistan: (props.politicalKurdistan || cfg.cover.politicalKurdistan).toUpperCase(),
    iraq: (props.politicalIraq || cfg.cover.politicalIraq).toUpperCase(),
  };
  const weather = (props.weather || seasonOf(to)).toUpperCase();

  // Sections in the order and with the titles set in Report settings,
  // numbered as in the originals. The AOR section needs a client, and only
  // the Weekly and Monthly reports have one.
  const keep = (key: string) => (key !== "AOR" || showAor) && (key !== "ACRONYMS" || acronymList.length > 0);
  // Every page after the contents, in order: sections and pages added in the editor.
  const sequence: string[] = props.pageOrder
    ? props.pageOrder.filter((key) => key.startsWith("page:") || keep(key))
    : (assessment ? cfg.sections.assessment : cfg.sections.standard).filter((sec) => sec.show && keep(sec.key)).map((sec) => sec.key);
  // Numbered sections only (added pages carry no number).
  const order = sequence.filter((key): key is SectionKey => !key.startsWith("page:"));
  const titleOf = (key: SectionKey) =>
    key === "AOR" && client ? `${cfg.titles.AOR} (${client.name.toUpperCase()} / ${aorName.toUpperCase()})` : cfg.titles[key];
  const toc = order.map(titleOf);
  const no = (key: SectionKey) => `${order.indexOf(key) + 1}.0`;
  // The risk assessment prints the POCs on its threat page when they are not a section of their own.
  const pocsOnThreatPage = !order.includes("EMERGENCY");

  // Threat-level table. Terrorism comes from the daily reports' levels; crime
  // and political stand at the levels Harekar's own reports print.
  const tt = cfg.threatTable;
  type TRow = { label: string; terror: ThreatLevel | null; crime: ThreatLevel; politics: ThreatLevel };
  const threatRows: TRow[] = [
    assessment
      ? { label: tt.cityLabel, terror: risk(["ERBIL"]) ?? kurdistan, crime: tt.city.crime, politics: tt.city.political }
      : { label: `AOR ${aorName.toUpperCase()}`, terror: risk(aor) ?? kurdistan, crime: tt.aor.crime, politics: tt.aor.political },
    { label: "KURDISTAN", terror: kurdistan, crime: tt.kurdistan.crime, politics: tt.kurdistan.political },
    { label: tt.northLabel, terror: north, crime: tt.north.crime, politics: tt.north.political },
    { label: "IRAQ WIDE", terror: iraq, crime: tt.iraq.crime, politics: tt.iraq.political },
  ];

  // Events map: one big map per page (weekly, monthly); otherwise one small
  // map per week (custom dates) or month (yearly), three to a landscape page.
  const SMALL_W = 260;
  const SMALL_H = 430;
  let smallMaps: { caption: string; events: MappedEvent[] }[] = [];
  if (assessment) {
    const groups = new Map<string, { caption: string; events: MappedEvent[] }>();
    for (const event of mapped) {
      const day = dayOf.get(event.item) ?? from;
      const span = periodFor(kind === "YEARLY" || kind === "SIXMONTH" ? "MONTHLY" : "WEEKLY", day)!;
      const key = span.from;
      // A week cut by the period's own start or end is shown as cut.
      const shown = { from: span.from < from ? from : span.from, to: span.to > to ? to : span.to };
      if (!groups.has(key)) groups.set(key, { caption: `Date: ${periodLabel(shown)}`, events: [] });
      groups.get(key)!.events.push(event);
    }
    smallMaps = [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([, g]) => {
        const chunks = chunkForCalloutMaps(g.events, SMALL_H, true);
        return chunks.map((chunk, i) => ({ caption: chunks.length > 1 ? `${g.caption} (${i + 1}/${chunks.length})` : g.caption, events: chunk }));
      });
  }
  const smallPages: (typeof smallMaps)[] = [];
  for (let i = 0; i < smallMaps.length; i += 3) smallPages.push(smallMaps.slice(i, i + 3));
  const bigMaps = assessment ? [] : chunkForCalloutMaps(mapped, 690);

  const headlineColor = assessment && !props.dailyLook ? "#0070c0" : REPORT_INK;
  const coverTitle = assessment ? `${upper}\n(${periodText})` : `${title} (${code} – ${periodText})`;

  /** A section: its title bar and content, or (Daily look) the Daily report's heading row and cell. */
  const sect = (title: string, content: ReactNode, keep = false) =>
    dl ? (
      <DailySection title={title} keep={keep}>
        {content}
      </DailySection>
    ) : (
      <>
        <Bar theme={theme}>{title}</Bar>
        {content}
      </>
    );
  const titled = (key: SectionKey) => `${no(key)} ${cfg.titles[key]}`;
  const headStyle = dl ? daily.summaryHead : styles.summaryHead;
  const headColor = (blue: boolean) => (dl ? REPORT_INK : blue ? "#0070c0" : "#3d3a1e");
  const proseStyle = dl ? daily.summaryText : styles.summaryText;

  const pocs = (
    <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 18 }}>
      {cfg.contacts.offices.map((office, i) => (
        <View key={i} style={[styles.pocCol, { flexBasis: "50%", flexGrow: 0, marginBottom: 12 }]} wrap={false}>
          {office.title && <Text style={styles.pocHead}>{office.title}</Text>}
          <Lines text={office.lines} />
        </View>
      ))}
      {client && (
        <View style={[styles.pocCol, { flexBasis: "50%", flexGrow: 0 }]} wrap={false}>
          <Text style={styles.pocHead}>{client.name.toUpperCase()} — SECURITY EMERGENCY #</Text>
          <Text style={styles.contactText}>{client.emergencyNumbers || "—"}</Text>
        </View>
      )}
    </View>
  );

  const regionSection = (key: SectionKey, region: ReportRegion) => {
    const list = byRegion.get(region) ?? [];
    return (
      sect(
        titled(key),
        <>
          {flow(key, "start")}
          {list.length === 0 && <Text style={styles.none}>No significant events were recorded in this area during the period.</Text>}
          {list.map(({ item, number }) => (
            <View key={number}>
              <EventEntry item={item} withSources={withSources} look={dl} />
              {storyAnchorsOn(elements, key).has(number) ? flow(key, `story:${number}`) : null}
            </View>
          ))}
          {flow(key, "end")}
        </>,
      )
    );
  };

  function renderSection(key: string) {
    if (key.startsWith("page:")) {
      const custom = props.customPages?.find((p) => `page:${p.id}` === key);
      return (
        <Page size="A4" style={{ fontFamily: REPORT_FONT, color: REPORT_INK, position: "relative" }}>
          <RunHead text={runHead} />
          {custom?.title ? (
            <View style={{ position: "absolute", top: 46, left: 28, right: 28 }}>
              {dl ? <DailyHead title={custom.title} /> : <Bar theme={theme}>{custom.title}</Bar>}
            </View>
          ) : null}
          <AbsoluteElements elements={elements} page={key} ctx={ctx} />
          <Foot text={cfg.footer} />
        </Page>
      );
    }
    switch (key) {
      case "SUMMARY":
        return sect(
          titled("SUMMARY"),
          <>
            {(props.summary?.trim() || hasRichContent(props.summaryHtml)) && (
              <View style={{ paddingBottom: 12 }} wrap={false}>
                <Text style={[headStyle, { color: headColor(assessment) }]}>EXECUTIVE SUMMARY</Text>
                {hasRichContent(props.summaryHtml) ? (
                  <RichText html={props.summaryHtml!} style={proseStyle} />
                ) : (
                  <Text style={proseStyle}>{props.summary}</Text>
                )}
              </View>
            )}
            {[
              {
                id: "k",
                head: "SECURITY SITUATION KURDISTAN",
                text: kurdistan && rank(kurdistan) >= 2 ? cfg.summary.kurdistanHigh : cfg.summary.kurdistan,
                map: <OverviewMap mode="KURDISTAN" width={232} height={152} />,
              },
              {
                id: "i",
                head: "SECURITY SITUATION IRAQ WIDE",
                text: cfg.summary.iraq,
                map: <OverviewMap mode="IRAQ" width={232} height={152} />,
              },
              ...(showAor
                ? [
                    {
                      id: "a",
                      head: "SECURITY SITUATION AREA OF OPERATIONS",
                      text: fillAorSummary(cfg.summary.aor, client!.name, aorName, aorEvents.length),
                      map: (
                        <AorMap
                          governorates={aor}
                          items={aorEvents.map((e) => e.item)}
                          area={client?.aorArea}
                          name={client?.aorName}
                          width={236}
                          height={160}
                        />
                      ),
                    },
                  ]
                : []),
            ]
              .filter((block) => block.text.trim())
              .map((block) => (
                <View key={block.id} style={styles.summaryBlock} wrap={false}>
                  <View style={{ flex: 1 }}>
                    <Text style={[headStyle, { color: headColor(assessment && block.id === "i") }]}>{block.head}</Text>
                    <Text style={proseStyle}>{block.text}</Text>
                  </View>
                  <View style={{ width: block.id === "a" ? 236 : 232, overflow: "hidden" }}>{block.map}</View>
                </View>
              ))}
            {cfg.summary.showTrends && props.trends && props.trends.length > 0 && (
              <View style={{ paddingTop: 14 }} wrap={false}>
                <Text style={[headStyle, { color: headColor(assessment) }]}>SECURITY TRENDS</Text>
                {props.trends.map((line, i) => (
                  <View key={i} style={{ flexDirection: "row", marginBottom: 4 }}>
                    <Text style={{ width: 12, fontSize: dl ? 8.6 : 10.5 }}>•</Text>
                    <Text style={{ flex: 1, fontSize: dl ? 8.6 : 10.5, lineHeight: 1.3, textAlign: "justify" }}>{line}</Text>
                  </View>
                ))}
              </View>
            )}
          </>,
        );
      case "MAP":
        return assessment
          ? (smallPages.length > 0 ? smallPages : [[]]).map((page, i) => (
              <Page key={`map-${i}`} size="A4" orientation="landscape" style={styles.landscape}>
                <RunHead text={runHead} />
                {i === 0 && (dl ? <DailyHead title={titled("MAP")} /> : <Bar theme={theme}>{`${no("MAP")}            ${cfg.titles.MAP}`}</Bar>)}
                {page.length === 0 ? (
                  <Text style={styles.none}>No events with a location in this period.</Text>
                ) : (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {page.map((m, k) => (
                      <View key={k} style={{ borderWidth: 0.9, borderColor: "#555" }}>
                        <CalloutMap events={m.events} width={SMALL_W} height={SMALL_H} compact caption={m.caption} />
                      </View>
                    ))}
                  </View>
                )}
                <Foot text={cfg.footer} />
              </Page>
            ))
          : (bigMaps.length > 0 ? bigMaps : [[]]).map((chunk, i) => (
              <Page key={`map-${i}`} size="A4" style={styles.page}>
                <RunHead text={runHead} />
                {dl ? (
                  <DailyHead title={`${titled("MAP")}${bigMaps.length > 1 ? ` (${i + 1}/${bigMaps.length})` : ""}`} />
                ) : (
                  <Bar theme={theme}>{`${no("MAP")} ${cfg.titles.MAP}${bigMaps.length > 1 ? ` (${i + 1}/${bigMaps.length})` : ""}`}</Bar>
                )}
                {chunk.length > 0 ? (
                  <CalloutMap events={chunk} width={539} height={690} />
                ) : (
                  <Text style={styles.none}>No events with a location in this period.</Text>
                )}
                <Foot text={cfg.footer} />
              </Page>
            ));
      case "KURDISTAN":
        return regionSection("KURDISTAN", "KURDISTAN_REGION");
      case "NORTH":
        return regionSection("NORTH", "IRAQ_NORTH");
      case "WIDE":
        return regionSection("WIDE", "IRAQ_WIDE");
      case "AOR":
        return sect(
          `${no("AOR")} ${titleOf("AOR")}`,
          <>
            {aorEvents.length === 0 && (
              <Text style={styles.none}>No significant events were recorded in the area of operations during the period.</Text>
            )}
            {aorEvents.map(({ item, number }) => (
              <EventEntry key={number} item={item} withSources={withSources} look={dl} />
            ))}
          </>,
        );
      case "THREAT": {
        // In the originals the POCs follow the threat table on the same page.
        const next = order[order.indexOf("THREAT") + 1];
        const table = (
          <>
            <View style={styles.tTable}>
              <View style={styles.tRow}>
                {["REGION", "TERRORISM", "CRIME", "POLITICAL"].map((h, i) => (
                  <Text key={h} style={[styles.tCell, { width: i === 0 ? "34%" : "22%", backgroundColor: dl ? GREY : "#bfbfbf", color: dl ? REPORT_INK : "#3d3a1e" }]}>
                    {h}
                  </Text>
                ))}
              </View>
              {threatRows.map((row) => (
                <View key={row.label} style={styles.tRow}>
                  <Text style={[styles.tCell, { width: "34%", textAlign: assessment ? "center" : "left", paddingLeft: 4, color: dl ? REPORT_INK : "#3d3a1e" }, dl ? { backgroundColor: "#ffffff" } : {}]}>
                    {row.label}
                  </Text>
                  <LevelCell level={row.terror} width="22%" />
                  <LevelCell level={row.crime} width="22%" />
                  <LevelCell level={row.politics} width="22%" />
                </View>
              ))}
            </View>
            {!dl && <View style={[styles.rule, { marginBottom: 14 }]} />}
            {/* With no POCs section of their own, the POCs print under the table. */}
            {pocsOnThreatPage && pocs}
          </>
        );
        return (
          <>
            {sect(titled("THREAT"), table, true)}
            {next === "EMERGENCY" && <View style={dl ? { marginTop: SECTION_GAP + 6 } : undefined}>{sect(titled("EMERGENCY"), pocs, true)}</View>}
          </>
        );
      }
      case "EMERGENCY":
        // Already printed under the threat table when it comes straight after it.
        if (order[order.indexOf("EMERGENCY") - 1] === "THREAT") return null;
        return sect(titled("EMERGENCY"), pocs, true);
      case "ACRONYMS":
        return sect(
          titled("ACRONYMS"),
          <>
            <View style={[styles.acroTable, dl ? { backgroundColor: "#ffffff" } : {}]}>
              {acronymColumns(acronymList, Math.min(3, acronymList.length)).map((column, i) => (
                <View key={i} style={styles.acroCol}>
                  {column.map((entry) => (
                    <Text key={entry.term} style={styles.acroRow}>
                      <Text style={styles.bold}>{entry.term}</Text> - {entry.definition}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          </>,
        );
    }
  }

  const contents = (
    <View wrap={false}>
      <Text style={[styles.tocTitle, styles.bold]}>TABLE OF CONTENTS</Text>
      <View style={[styles.rule, { width: 300, marginBottom: 12 }]} />
      {toc.map((name, i) => (
        <Text key={name} style={styles.tocLine}>
          {i + 1}.0 {name}
        </Text>
      ))}
      <View style={[styles.rule, { width: 300, marginTop: 4 }]} />
    </View>
  );
  const groups = flowGroups(sequence, (key) => key === "MAP");
  // The contents list goes on the first page of sections; with none (a map first), on a page of its own.
  const firstFlow = groups.findIndex((group) => group.flow);
  const tocGroup = firstFlow === 0 ? 0 : -1;

  return (
    <Document title={`${title} — ${periodLabel({ from, to })}`} author="Harekar For Private Guarding">
      {/* ---- cover ---- */}
      <Page size="A4" style={{ fontFamily: REPORT_FONT, color: REPORT_INK, position: "relative" }}>
        <RunHead text={runHead} />
        {props.boxes ? (
          <LogoCard logo={logo} left={props.boxes.harekar.x} top={props.boxes.harekar.y} width={props.boxes.harekar.w} height={props.boxes.harekar.h} card={props.logoCard !== false} />
        ) : (
          <LogoCard logo={logo} left={assessment ? 352 : 318} top={44} card={props.logoCard !== false} />
        )}
        <Text
          style={[
            styles.coverTitle,
            assessment ? { color: headlineColor, fontWeight: "bold", textDecoration: "underline", fontSize: 11 } : {},
          ]}
        >
          {assessment ? coverTitle : (
            <>
              {title} <Text style={styles.bold}>({code} – {periodText})</Text>
            </>
          )}
        </Text>

        <View style={[styles.coverLeft, { top: 168 }]}>
          <Text style={[styles.hl, { color: headlineColor, fontSize: assessment ? 12.5 : 10.5 }]}>SECURITY HIGHLIGHTS</Text>
          <Text style={styles.hlLine}>
            KURDISTAN THREAT LEVEL: <Text style={styles.bold}>{kurdistan ? THREAT_LABEL[kurdistan] : "—"}</Text>
          </Text>
          {assessment && (
            <Text style={styles.hlLine}>
              NORTH IRAQ THREAT LEVEL:{" "}
              <Text style={[styles.bold, north && rank(north) >= 2 ? { color: RED } : {}]}>{north ? THREAT_LABEL[north] : "—"}</Text>
            </Text>
          )}
          <Text style={[styles.hlLine, { marginBottom: 18 }]}>
            IRAQ WIDE THREAT LEVEL:{" "}
            <Text style={[styles.bold, assessment && iraq && rank(iraq) >= 2 ? { color: RED } : {}]}>{iraq ? THREAT_LABEL[iraq] : "—"}</Text>
          </Text>
          <Text style={[styles.hl, { color: headlineColor, fontSize: assessment ? 12.5 : 10.5 }]}>POLITICAL HIGHLIGHTS:</Text>
          <Text style={styles.hlLine}>
            POLITICAL SITUATION KURDISTAN: <Text style={styles.bold}>{political.kurdistan}</Text>
          </Text>
          <Text style={[styles.hlLine, { marginBottom: 16 }]}>
            POLITICAL SITUATION IRAQ WIDE: <Text style={styles.bold}>{political.iraq}</Text>
          </Text>
          <Text style={styles.hlLine}>
            WEATHER CONDITIONS: <Text style={styles.bold}>{weather}</Text>
          </Text>
        </View>
        {coverPhoto && (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img>
          <Image
            src={coverPhoto}
            style={
              props.boxes
                ? { position: "absolute", left: props.boxes.photo.x, top: props.boxes.photo.y, width: props.boxes.photo.w, height: props.boxes.photo.h, objectFit: "cover" }
                : [styles.coverPhoto, assessment ? { top: 172, height: 210 } : {}]
            }
          />
        )}
        <View style={[styles.coverRule, { top: 392 }]} />

        <View style={[styles.coverLeft, { top: 410, left: 28 }]}>
          {assessment ? (
            <>
              <Text style={[styles.hl, { color: headlineColor, fontSize: 12.5, marginBottom: 22 }]}>KURDISTAN REGION THREAT LEVEL:</Text>
              <Text style={[styles.hlLine, { marginBottom: 18 }]}>
                TERRORIST THREATS: <Text style={styles.bold}>{kurdistan ? THREAT_LABEL[kurdistan] : "—"}</Text>
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.hl, { marginBottom: 2 }]}>AOR</Text>
              <Text style={[styles.hl, { marginBottom: 22 }]}>{aorName.toUpperCase()}</Text>
              <Text style={[styles.hlLine, { marginBottom: 18 }]}>
                AREA TERRORIST THREATS: <Text style={styles.bold}>{THREAT_LABEL[risk(aor) ?? kurdistan ?? "MODERATE"]}</Text>
              </Text>
            </>
          )}
          <Text style={[styles.hlLine, { marginBottom: 18 }]}>
            {assessment ? "" : "AREA "}CRIME ACTIVITIES: <Text style={styles.bold}>{cfg.cover.crime.toUpperCase()}</Text>
          </Text>
          <Text style={[styles.hlLine, { marginBottom: 18 }]}>
            LOCAL COMMUNITY ISSUES / COMPLAINS: <Text style={styles.bold}>{cfg.cover.community.toUpperCase()}</Text>
          </Text>
          <Text style={styles.hlLine}>
            ROUTES TO{assessment ? "" : " AREA"}: IN – OUT: <Text style={styles.bold}>{cfg.cover.routes.toUpperCase()}</Text>
          </Text>
        </View>
        {!assessment && (
          <View style={styles.aorMapBox}>
            <AorMap governorates={aor} items={aorEvents.map((e) => e.item)} area={client?.aorArea} name={client?.aorName} />
          </View>
        )}
        {clientLogo && props.boxes?.client && (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img>
          <Image src={clientLogo} style={{ position: "absolute", left: props.boxes.client.x, top: props.boxes.client.y, width: props.boxes.client.w, height: props.boxes.client.h, objectFit: "contain" }} />
        )}
        {assessment && clientLogo && !props.boxes?.client && (
          // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img>
          <Image src={clientLogo} style={{ position: "absolute", left: 330, top: 440, width: 200, height: 110, objectFit: "contain" }} />
        )}
        <View style={[styles.coverRule, { top: 618 }]} />

        <View style={{ position: "absolute", left: 22, top: 632, width: 240 }}>
          {clientLogo && !props.boxes?.client && (
            // eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img>
            <Image src={clientLogo} style={styles.clientLogo} />
          )}
          <Text style={[styles.contactText, { marginTop: clientLogo && !props.boxes?.client ? 0 : 52 }]}>SECURITY EMERGENCY #</Text>
          {client?.emergencyNumbers && <Text style={styles.contactText}>{client.emergencyNumbers}</Text>}
        </View>
        <View style={{ position: "absolute", right: 28, top: 632, width: 240, alignItems: "flex-end" }}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
          <Image src={logo} style={styles.smallLogo} />
          <Text style={styles.contactText}>SECURITY EMERGENCY #</Text>
          <Text style={styles.contactText}>{cfg.contacts.emergency}</Text>
          <Lines text={cfg.contacts.emails} />
        </View>
        <AbsoluteElements elements={elements} page="COVER" ctx={ctx} />
        <Foot text={cfg.footer} />
      </Page>

      {/* ---- the sections: they run on from each other (no half-empty pages); the
          contents list heads the first run. The map pages stay pages of their own. ---- */}
      {tocGroup === -1 && (
        <Page size="A4" style={styles.page}>
          <RunHead text={runHead} />
          {contents}
          <Foot text={cfg.footer} />
        </Page>
      )}
      {groups.map((group, g) => {
        if (!group.flow) return <Fragment key={group.keys[0]}>{renderSection(group.keys[0])}</Fragment>;
        const parts = group.keys.map((key) => ({ key, body: renderSection(key) })).filter((part) => part.body);
        const withToc = g === tocGroup;
        if (parts.length === 0 && !withToc) return null;
        return (
          <Page key={group.keys.join("+")} size="A4" style={styles.page}>
            <RunHead text={runHead} />
            {withToc && contents}
            {parts.map((part, i) => (
              <View key={part.key} style={i > 0 || withToc ? { marginTop: SECTION_GAP + 6 } : undefined}>
                {part.body}
              </View>
            ))}
            <Foot text={cfg.footer} />
          </Page>
        );
      })}
    </Document>
  );
}
