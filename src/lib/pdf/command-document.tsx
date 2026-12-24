import { Document, Image, Link, Page, Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import { MATRIX_GROUPS, PAGE_W, coverBoxesOf, printedPages, type PresetDesign, type ReportKind } from "@/lib/report-design";
import { orderReportEvents, type NumberedEvent } from "@/lib/report-order";
import { placesOf } from "@/lib/report-geo";
import {
  THREAT_LEVELS,
  type GovernorateKey,
  type GovernorateRiskEntry,
  type ReportCategory,
  type ReportNewsItem,
  type ThreatLevel,
} from "@/lib/report-shape";
import { acronymColumns, type Acronym } from "./acronyms";
import { AbsoluteElements, FlowElements, MapSvg, storyAnchorsOn, type ElementContext, type PrintElement } from "./elements-pdf";
import { CLASSIFICATION_LABEL, GOVERNORATE_LABEL, REPORT_REGION_HEADING } from "./report-labels";
import { RichText, hasRichContent } from "./rich-pdf";
import { isRtl } from "./rtl";

/**
 * "Design A — Command" (client brief, 22 Dec 2026): dark command bars with a
 * gold accent, threat meters on the cover, acronyms on page 2, one page per
 * region with each story as a block (number, tags, severity, headline, text,
 * source), the event map coloured from the risk matrix, and the matrix itself.
 * Used by every report kind; the period kinds show the period on the cover
 * and add a general summary page.
 */

export type CommandProps = {
  kind: ReportKind;
  /** "22 December 2026" or "01 – 31 December 2026". */
  dateLabel: string;
  coverTitle: string;
  kurdistanThreat: ThreatLevel;
  iraqThreat: ThreatLevel;
  northThreat: ThreatLevel | null;
  politicalKurdistan: string;
  politicalIraq: string;
  weather: string;
  summary: string;
  summaryHtml: string;
  items: ReportNewsItem[];
  governorates: GovernorateRiskEntry[];
  hiddenGovernorates: GovernorateKey[];
  withSources: boolean;
  design: PresetDesign;
  logo: Buffer;
  /** Null: the design has no cover photo. */
  coverPhoto: Buffer | null;
  clientLogo: Buffer | null;
  clientName: string | null;
  acronyms: readonly Acronym[];
  elements: PrintElement[];
  /** Period reports: the general summary page's paragraphs and trend lines. */
  periodSummary?: { kurdistan: string; iraq: string; trends: string[] };
};

const CATEGORY_WORD: Record<ReportCategory, string> = {
  SECURITY: "security",
  ECONOMIC: "economic",
  MINISTERIAL: "ministerial",
  GOVERNANCE_POLITICAL: "political",
  LOCAL_INTERNATIONAL: "local & international",
};
const SEVERITY = { LOW: { label: "Low", color: "#2e7d32" }, MEDIUM: { label: "Medium", color: "#c77700" }, HIGH: { label: "High", color: "#c62828" } };
const TREND = { RISING: "↑ Rising", STABLE: "→ Stable", EASING: "↓ Falling" } as const;
const LEVEL_WORD: Record<ThreatLevel, string> = { LOW: "LOW", MODERATE: "MODERATE", HIGH: "HIGH", CRITICAL: "CRITICAL" };
const MARGIN = 36;
const TEXT_W = PAGE_W - MARGIN * 2;

/** "Erbil, economic, border" — the brief's tag line. */
function tagLine(item: ReportNewsItem): string {
  const place = placesOf(item)[0];
  const gov = place?.governorate ? GOVERNORATE_LABEL[place.governorate] : null;
  // "Erbil, Erbil" when the town and its governorate share a name: once is enough.
  const where = place?.area && gov && place.area.trim().toLowerCase() !== gov.toLowerCase() ? `${place.area}, ${gov}` : (place?.area ?? gov);
  const type = item.classification && item.classification !== "GENERAL" ? CLASSIFICATION_LABEL[item.classification] : null;
  return [where, item.category ? CATEGORY_WORD[item.category] : null, type?.toLowerCase()].filter(Boolean).join(", ");
}

function Lines({ text, style, link }: { text: string; style: Style; link: string }) {
  return (
    <>
      {text
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .map((line, i) =>
          line.includes("@") ? (
            <Link key={i} src={`mailto:${line}`} style={[style, { color: link, textDecoration: "none" }]}>
              {line}
            </Link>
          ) : (
            <Text key={i} style={style}>
              {line}
            </Text>
          ),
        )}
    </>
  );
}

export function CommandDocument(props: CommandProps) {
  const { design, kind } = props;
  const s = design.style.textSize / 100;
  const font = [design.style.font, "NotoNaskhArabic"];
  const ink = design.style.colors.text;
  const link = design.style.colors.link;
  const dark = design.dark;
  const accent = design.accent;
  const fs = (n: number) => Math.round(n * s * 10) / 10;
  const isDaily = kind === "DAILY";
  const reportName = design.coverTitle.split("\n")[0] || "Security Report";

  const { sections, numbered } = orderReportEvents(props.items);
  const byRegion = new Map(sections.map((sec) => [sec.region, sec.events]));
  const risk = Object.fromEntries(props.governorates.map((g) => [g.governorate, g.risk])) as Partial<Record<GovernorateKey, ThreatLevel>>;
  const ctx: ElementContext = { accent, dark, ink, font, events: numbered, risk, threatColors: design.threatColors };
  const located = numbered.filter(({ item }) => placesOf(item).length > 0);

  const page: Style = { fontFamily: font, color: ink, paddingTop: 58, paddingBottom: 54, paddingHorizontal: MARGIN };

  const header = () => (
    <View fixed style={{ position: "absolute", top: 20, left: MARGIN, right: MARGIN, flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: accent, paddingBottom: 4 }}>
      <Text style={{ fontSize: 7.5, letterSpacing: 1.2, color: dark, fontWeight: "bold" }}>HAREKAR GROUP</Text>
      <Text style={{ fontSize: 7.5, color: "#555555" }}>
        {reportName} · {props.dateLabel}
      </Text>
    </View>
  );
  const footer = () => (
    <View fixed style={{ position: "absolute", bottom: 20, left: MARGIN, right: MARGIN, flexDirection: "row", justifyContent: "space-between" }}>
      <Text style={{ fontSize: 7, color: "#777777", letterSpacing: 1 }}>CONFIDENTIAL · WWW.HAREKARGROUP.COM</Text>
      <Text style={{ fontSize: 7, color: "#777777" }} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
    </View>
  );
  const bar = (title: string, chip?: ThreatLevel | null) => (
    <View minPresenceAhead={80} style={{ flexDirection: "row", alignItems: "center", backgroundColor: dark, paddingVertical: 6, paddingHorizontal: 10, marginBottom: 10, borderLeftWidth: 4, borderLeftColor: accent }}>
      <Text style={{ flex: 1, color: "#ffffff", fontSize: fs(12), fontWeight: "bold", letterSpacing: 1 }}>{title}</Text>
      {chip ? (
        <Text style={{ color: "#ffffff", backgroundColor: design.threatColors[chip], fontSize: fs(8), fontWeight: "bold", paddingVertical: 2, paddingHorizontal: 6 }}>
          THREAT: {LEVEL_WORD[chip]}
        </Text>
      ) : null}
    </View>
  );

  const meter = (label: string, level: ThreatLevel | null) => {
    const filled = level ? THREAT_LEVELS.indexOf(level) + 1 : 0;
    return (
      <View style={{ marginBottom: 12 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 3 }}>
          <Text style={{ fontSize: fs(8.5), color: "#444444", letterSpacing: 0.5 }}>{label}</Text>
          <Text style={{ fontSize: fs(9), fontWeight: "bold", color: level ? design.threatColors[level] : ink }}>{level ? LEVEL_WORD[level] : "—"}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 3 }}>
          {THREAT_LEVELS.map((l, i) => (
            <View key={l} style={{ flex: 1, height: 7, backgroundColor: i < filled && level ? design.threatColors[level] : "#d9dde3" }} />
          ))}
        </View>
      </View>
    );
  };

  const story = (event: NumberedEvent) => {
    const { item, number } = event;
    const severity = item.severity ? SEVERITY[item.severity] : null;
    const tags = tagLine(item);
    const rtl = isRtl(item.title);
    return (
      <View wrap={false} style={{ flexDirection: "row", borderBottomWidth: 0.6, borderBottomColor: "#d5d8dd", paddingVertical: 7 }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: dark, alignItems: "center", justifyContent: "center", marginRight: 9 }}>
          <Text style={{ color: "#ffffff", fontSize: fs(9), fontWeight: "bold" }}>{number}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 2 }}>
            <Text style={{ flex: 1, fontSize: fs(7.5), color: "#6b6b6b", textTransform: "uppercase", letterSpacing: 0.5 }}>{tags}</Text>
            {severity ? (
              <Text style={{ fontSize: fs(7), color: "#ffffff", backgroundColor: severity.color, paddingVertical: 1.5, paddingHorizontal: 5, fontWeight: "bold" }}>
                {severity.label.toUpperCase()}
              </Text>
            ) : null}
          </View>
          <Text style={{ fontSize: fs(10.5), fontWeight: "bold", marginBottom: 3, textAlign: rtl ? "right" : "left" }}>{item.title}</Text>
          {hasRichContent(item.bodyHtml) ? (
            <RichText html={item.bodyHtml} style={{ fontSize: fs(9), lineHeight: 1.32, textAlign: "justify" }} />
          ) : (
            <Text style={{ fontSize: fs(9), lineHeight: 1.32, textAlign: isRtl(item.body) ? "right" : "justify" }}>{item.body}</Text>
          )}
          {props.withSources && item.url ? (
            <Link src={item.url} style={{ fontSize: fs(7.5), color: link, marginTop: 2 }}>
              Source: {item.url}
            </Link>
          ) : null}
        </View>
      </View>
    );
  };

  const storiesOf = (pageKey: string, events: NumberedEvent[]) => {
    const anchors = storyAnchorsOn(props.elements, pageKey);
    return (
      <>
        {events.map((event) => (
          <View key={event.number}>
            {story(event)}
            {anchors.has(event.number) ? (
              <FlowElements elements={props.elements} page={pageKey} anchor={`story:${event.number}`} ctx={ctx} textWidth={TEXT_W} />
            ) : null}
          </View>
        ))}
      </>
    );
  };

  const titleOf = (key: string) => design.pageTitles[key] ?? key;
  const flowStart = (key: string) => <FlowElements elements={props.elements} page={key} anchor="start" ctx={ctx} textWidth={TEXT_W} />;
  const flowEnd = (key: string) => <FlowElements elements={props.elements} page={key} anchor="end" ctx={ctx} textWidth={TEXT_W} />;

  function renderPage(key: string) {
    if (key.startsWith("page:")) {
      const custom = design.customPages.find((p) => `page:${p.id}` === key);
      return (
        <Page key={key} size="A4" style={{ fontFamily: font, color: ink, position: "relative" }}>
          {header()}
          {custom?.title ? (
            <View style={{ position: "absolute", top: 46, left: MARGIN, right: MARGIN }}>
              {bar(custom.title.toUpperCase())}
            </View>
          ) : null}
          <AbsoluteElements elements={props.elements} page={key} ctx={ctx} />
          {footer()}
        </Page>
      );
    }
    switch (key) {
      case "ACRONYMS": {
        if (props.acronyms.length === 0) return null;
        const columns = acronymColumns(props.acronyms, Math.min(3, props.acronyms.length));
        return (
          <Page key={key} size="A4" style={page}>
            {header()}
            {bar(titleOf("ACRONYMS"))}
            {flowStart(key)}
            <View style={{ flexDirection: "row", gap: 10 }}>
              {columns.map((column, i) => (
                <View key={i} style={{ flex: 1 }}>
                  {column.map((entry) => (
                    <View key={entry.term} style={{ flexDirection: "row", borderBottomWidth: 0.4, borderBottomColor: "#d5d8dd", paddingVertical: 2 }}>
                      <Text style={{ width: 46, fontSize: fs(7.6), fontWeight: "bold", color: dark }}>{entry.term}</Text>
                      <Text style={{ flex: 1, fontSize: fs(7.6), color: "#333333" }}>{entry.definition}</Text>
                    </View>
                  ))}
                </View>
              ))}
            </View>
            {flowEnd(key)}
            <View wrap={false} style={{ marginTop: 18, borderTopWidth: 2, borderTopColor: accent, paddingTop: 8 }}>
              <Lines text={design.contactBlock} style={{ fontSize: fs(9), lineHeight: 1.35 }} link={link} />
            </View>
            {footer()}
          </Page>
        );
      }
      case "KURDISTAN":
      case "IRAQ": {
        const regions = key === "KURDISTAN" ? (["KURDISTAN_REGION"] as const) : (["IRAQ_NORTH", "IRAQ_WIDE"] as const);
        const groups = regions.map((region) => ({ region, events: byRegion.get(region) ?? [] }));
        const any = groups.some((g) => g.events.length > 0);
        return (
          <Page key={key} size="A4" style={page}>
            {header()}
            {bar(titleOf(key), key === "KURDISTAN" ? props.kurdistanThreat : props.iraqThreat)}
            {flowStart(key)}
            {!any ? <Text style={{ fontSize: fs(9.5), fontStyle: "italic", color: "#555555" }}>No significant events were recorded.</Text> : null}
            {groups.map(({ region, events }) =>
              events.length === 0 ? null : (
                <View key={region}>
                  {key === "IRAQ" ? (
                    <Text minPresenceAhead={60} style={{ fontSize: fs(9), fontWeight: "bold", color: dark, letterSpacing: 1, marginTop: 6, marginBottom: 2, textTransform: "uppercase" }}>
                      {REPORT_REGION_HEADING[region]}
                    </Text>
                  ) : null}
                  {storiesOf(key, events)}
                </View>
              ),
            )}
            {flowEnd(key)}
            {footer()}
          </Page>
        );
      }
      case "MAP": {
        const mapW = TEXT_W;
        const mapH = 400;
        return (
          <Page key={key} size="A4" style={page}>
            {header()}
            {bar(titleOf("MAP"))}
            <Text style={{ fontSize: fs(8.5), color: "#555555", marginBottom: 6 }}>
              {located.length} of {numbered.length} {numbered.length === 1 ? "story has" : "stories have"} a location. Governorates are coloured from the risk matrix.
            </Text>
            {flowStart(key)}
            <MapSvg width={mapW} height={mapH} focus="iraq" ctx={ctx} />
            <View style={{ flexDirection: "row", gap: 12, marginTop: 6, marginBottom: 10 }}>
              {THREAT_LEVELS.map((level) => (
                <View key={level} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <View style={{ width: 9, height: 9, backgroundColor: design.threatColors[level] }} />
                  <Text style={{ fontSize: fs(7.5) }}>{LEVEL_WORD[level].charAt(0) + LEVEL_WORD[level].slice(1).toLowerCase()}</Text>
                </View>
              ))}
            </View>
            {located.length > 0 ? (
              <View>
                <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: dark, paddingBottom: 2 }}>
                  <Text style={{ width: "8%", fontSize: fs(7.5), fontWeight: "bold" }}>No.</Text>
                  <Text style={{ width: "28%", fontSize: fs(7.5), fontWeight: "bold" }}>Place</Text>
                  <Text style={{ width: "64%", fontSize: fs(7.5), fontWeight: "bold" }}>Story</Text>
                </View>
                {located.map(({ item, number }) => {
                  const place = placesOf(item)[0];
                  return (
                    <View key={number} wrap={false} style={{ flexDirection: "row", borderBottomWidth: 0.4, borderBottomColor: "#d5d8dd", paddingVertical: 2.5 }}>
                      <Text style={{ width: "8%", fontSize: fs(8), fontWeight: "bold" }}>{number}</Text>
                      <Text style={{ width: "28%", fontSize: fs(8) }}>
                        {[place?.area, place?.governorate ? GOVERNORATE_LABEL[place.governorate] : null].filter(Boolean).join(", ")}
                      </Text>
                      <Text style={{ width: "64%", fontSize: fs(8) }}>{item.title}</Text>
                    </View>
                  );
                })}
              </View>
            ) : null}
            {flowEnd(key)}
            {footer()}
          </Page>
        );
      }
      case "MATRIX": {
        const hidden = new Set(props.hiddenGovernorates);
        const rowOf = new Map(props.governorates.map((g) => [g.governorate, g]));
        return (
          <Page key={key} size="A4" style={page}>
            {header()}
            {bar(titleOf("MATRIX"))}
            {flowStart(key)}
            {MATRIX_GROUPS.map((group) => {
              const rows = group.governorates.filter((g) => !hidden.has(g)).map((g) => rowOf.get(g)).filter((r): r is GovernorateRiskEntry => Boolean(r));
              if (rows.length === 0) return null;
              return (
                <View key={group.key} wrap={false} style={{ marginBottom: 8 }}>
                  <Text style={{ fontSize: fs(9), fontWeight: "bold", color: dark, letterSpacing: 0.8, marginBottom: 2, textTransform: "uppercase" }}>{group.label}</Text>
                  <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: dark, paddingBottom: 2 }}>
                    <Text style={{ width: "22%", fontSize: fs(7.5), fontWeight: "bold" }}>Governorate</Text>
                    <Text style={{ width: "16%", fontSize: fs(7.5), fontWeight: "bold" }}>Threat</Text>
                    <Text style={{ width: "14%", fontSize: fs(7.5), fontWeight: "bold" }}>Trend</Text>
                    <Text style={{ width: "48%", fontSize: fs(7.5), fontWeight: "bold" }}>Driver</Text>
                  </View>
                  {rows.map((row) => (
                    <View key={row.governorate} style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 0.4, borderBottomColor: "#d5d8dd", paddingVertical: 2.5 }}>
                      <Text style={{ width: "22%", fontSize: fs(8.5), fontWeight: "bold" }}>{GOVERNORATE_LABEL[row.governorate]}</Text>
                      <View style={{ width: "16%" }}>
                        <Text style={{ alignSelf: "flex-start", fontSize: fs(7.5), color: "#ffffff", fontWeight: "bold", backgroundColor: design.threatColors[row.risk], paddingVertical: 1.5, paddingHorizontal: 5 }}>
                          {LEVEL_WORD[row.risk]}
                        </Text>
                      </View>
                      <Text style={{ width: "14%", fontSize: fs(8.5) }}>{TREND[row.trend]}</Text>
                      <Text style={{ width: "48%", fontSize: fs(8.2), lineHeight: 1.25 }}>{row.driver || "—"}</Text>
                    </View>
                  ))}
                </View>
              );
            })}
            {flowEnd(key)}
            {footer()}
          </Page>
        );
      }
      case "SUMMARY": {
        const sum = props.periodSummary;
        return (
          <Page key={key} size="A4" style={page}>
            {header()}
            {bar(titleOf("SUMMARY"))}
            {flowStart(key)}
            {sum?.kurdistan ? (
              <View style={{ marginBottom: 10 }}>
                <Text style={{ fontSize: fs(9.5), fontWeight: "bold", color: dark, marginBottom: 3 }}>SECURITY SITUATION KURDISTAN</Text>
                <Text style={{ fontSize: fs(9.5), lineHeight: 1.35, textAlign: "justify" }}>{sum.kurdistan}</Text>
              </View>
            ) : null}
            {sum?.iraq ? (
              <View style={{ marginBottom: 10 }}>
                <Text style={{ fontSize: fs(9.5), fontWeight: "bold", color: dark, marginBottom: 3 }}>SECURITY SITUATION IRAQ WIDE</Text>
                <Text style={{ fontSize: fs(9.5), lineHeight: 1.35, textAlign: "justify" }}>{sum.iraq}</Text>
              </View>
            ) : null}
            {sum && sum.trends.length > 0 ? (
              <View style={{ marginBottom: 10 }}>
                <Text style={{ fontSize: fs(9.5), fontWeight: "bold", color: dark, marginBottom: 3 }}>SECURITY TRENDS</Text>
                {sum.trends.map((line, i) => (
                  <View key={i} style={{ flexDirection: "row", marginBottom: 3 }}>
                    <Text style={{ width: 10, fontSize: fs(9.5) }}>•</Text>
                    <Text style={{ flex: 1, fontSize: fs(9.5), lineHeight: 1.3 }}>{line}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {flowEnd(key)}
            {footer()}
          </Page>
        );
      }
      default:
        return null;
    }
  }

  const coverTitleLines = props.coverTitle.split("\n").filter((l) => l.trim());
  const boxes = coverBoxesOf(props.design, props.kind);
  const titleRight = props.clientLogo ? 170 : MARGIN;

  return (
    <Document title={`${reportName} — ${props.dateLabel}`} author="Harekar For Private Guarding">
      <Page size="A4" style={{ fontFamily: font, color: ink, position: "relative" }}>
        <View style={{ position: "absolute", left: 0, top: 0, width: PAGE_W, height: 150, backgroundColor: dark }} />
        <View style={{ position: "absolute", left: 0, top: 150, width: PAGE_W, height: 3, backgroundColor: accent }} />
        <View style={{ position: "absolute", left: boxes.harekar.x, top: boxes.harekar.y, width: boxes.harekar.w, height: boxes.harekar.h, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" }}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
          <Image src={props.logo} style={{ width: boxes.harekar.w - 16, height: boxes.harekar.h - 12, objectFit: "contain" }} />
        </View>
        {props.clientLogo && boxes.client ? (
          <View style={{ position: "absolute", left: boxes.client.x, top: boxes.client.y, width: boxes.client.w, height: boxes.client.h, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
            <Image src={props.clientLogo} style={{ width: boxes.client.w - 12, height: boxes.client.h - 12, objectFit: "contain" }} />
          </View>
        ) : null}
        <View style={{ position: "absolute", left: 214, right: titleRight, top: 36 }}>
          {coverTitleLines.map((line, i) => (
            <Text key={i} style={{ color: "#ffffff", fontSize: i === 0 ? 19 : 11.5, fontWeight: i === 0 ? "bold" : "normal", marginBottom: 3 }}>
              {line}
            </Text>
          ))}
          <Text style={{ color: accent, fontSize: 11, fontWeight: "bold", marginTop: 4, letterSpacing: 0.6 }}>
            {isDaily ? "REPORTING DATE: " : "REPORTING PERIOD: "}
            {props.dateLabel.toUpperCase()}
          </Text>
          {props.clientName ? <Text style={{ color: "#d9dde3", fontSize: 9, marginTop: 3 }}>Prepared for {props.clientName}</Text> : null}
        </View>

        <View style={{ position: "absolute", left: MARGIN, top: 178, width: 262 }}>
          <Text style={{ fontSize: 9, fontWeight: "bold", color: accent, letterSpacing: 1.5, marginBottom: 8 }}>SECURITY POSTURE</Text>
          {meter("KURDISTAN THREAT LEVEL", props.kurdistanThreat)}
          {!isDaily && props.northThreat ? meter("NORTH IRAQ THREAT LEVEL", props.northThreat) : null}
          {meter("IRAQ-WIDE THREAT LEVEL", props.iraqThreat)}
          <Text style={{ fontSize: 9, fontWeight: "bold", color: accent, letterSpacing: 1.5, marginTop: 4, marginBottom: 6 }}>POLITICAL SITUATION</Text>
          {[
            ["Kurdistan", props.politicalKurdistan],
            ["Iraq wide", props.politicalIraq],
          ].map(([label, value]) => (
            <View key={label} style={{ flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#d5d8dd", paddingVertical: 3 }}>
              <Text style={{ flex: 1, fontSize: 9 }}>{label}</Text>
              <Text style={{ fontSize: 9, fontWeight: "bold" }}>{(value || "—").toUpperCase()}</Text>
            </View>
          ))}
          <Text style={{ fontSize: 9, fontWeight: "bold", color: accent, letterSpacing: 1.5, marginTop: 12, marginBottom: 4 }}>WEATHER</Text>
          <Text style={{ fontSize: 9.5 }}>{props.weather || "—"}</Text>
        </View>
        {props.coverPhoto ? (
          <View style={{ position: "absolute", left: boxes.photo.x, top: boxes.photo.y, width: boxes.photo.w, height: boxes.photo.h, borderWidth: 3, borderColor: dark }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf's <Image>, not an <img> */}
            <Image src={props.coverPhoto} style={{ width: boxes.photo.w - 6, height: boxes.photo.h - 6, objectFit: "cover" }} />
          </View>
        ) : null}

        {props.summary.trim() ? (
          <View style={{ position: "absolute", left: MARGIN, right: MARGIN, top: 424, maxHeight: 318, overflow: "hidden", borderLeftWidth: 3, borderLeftColor: accent, backgroundColor: "#f5f6f8", paddingVertical: 8, paddingHorizontal: 10 }}>
            <Text style={{ fontSize: 9, fontWeight: "bold", color: dark, letterSpacing: 1.5, marginBottom: 4 }}>EXECUTIVE SUMMARY</Text>
            {hasRichContent(props.summaryHtml) ? (
              <RichText html={props.summaryHtml} style={{ fontSize: 9.5, lineHeight: 1.35, textAlign: "justify" }} />
            ) : (
              <Text style={{ fontSize: 9.5, lineHeight: 1.35, textAlign: "justify" }}>{props.summary}</Text>
            )}
          </View>
        ) : null}

        <View style={{ position: "absolute", left: 0, bottom: 0, width: PAGE_W, height: 78, backgroundColor: dark, borderTopWidth: 3, borderTopColor: accent, flexDirection: "row", alignItems: "center", paddingHorizontal: MARGIN }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: accent, fontSize: 9, fontWeight: "bold", letterSpacing: 1.5 }}>SECURITY EMERGENCY #</Text>
            <Text style={{ color: "#ffffff", fontSize: 14, fontWeight: "bold", marginTop: 2 }}>{design.emergency.line}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Lines text={design.emergency.email} style={{ fontSize: 9.5 }} link="#ffffff" />
            <Text style={{ color: "#9aa3ae", fontSize: 7.5, marginTop: 3, letterSpacing: 1 }}>WWW.HAREKARGROUP.COM</Text>
          </View>
        </View>

        <AbsoluteElements elements={props.elements} page="COVER" ctx={ctx} />
      </Page>

      {printedPages(design).map((key) => renderPage(key))}
    </Document>
  );
}
