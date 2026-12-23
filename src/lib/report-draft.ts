import { isDay } from "@/lib/report-periods";
import { richOrPlain, richToPlain, sanitizeRich } from "@/lib/rich-text";
import { resolveLayout, isReportKind, type ReportKind, type ReportLayout, EMPTY_LAYOUT } from "@/lib/report-design";
import {
  EVENT_CLASSIFICATIONS,
  EVENT_SEVERITIES,
  GOVERNORATES,
  MANUAL_FIELDS,
  REGIONS,
  REPORT_CATEGORIES,
  REPORT_REGIONS,
  RISK_TRENDS,
  THREAT_LEVELS,
  type EventClassification,
  type EventPlace,
  type EventSeverity,
  type GovernorateKey,
  type GovernorateRiskEntry,
  type ManualField,
  type Region,
  type ReportCategory,
  type ReportNewsItem,
  type ReportRegion,
  type RiskTrend,
  type ThreatLevel,
} from "@/lib/report-shape";

/**
 * One report as the editor holds it, whatever its kind: the Daily report's
 * cover fields, stories and risk matrix, or a period report's — the same
 * fields "set for the whole period, pre-filled from the latest daily report"
 * (brief, page 12) — plus its layout (`report-design.ts`).
 *
 * The editor sends this to the server to see the Final report (the real PDF)
 * and to publish a period report; the server checks every field again with
 * `resolveDraft`. Client-safe.
 */
export type ReportDraft = {
  kind: ReportKind;
  /** Daily: the report day. Period: the last day of the period. */
  date: string;
  from: string;
  to: string;
  /** Period reports: the client (area of operations) it is made for. */
  clientId: string | null;
  kurdistanThreat: ThreatLevel;
  iraqThreat: ThreatLevel;
  /** Period reports: North Iraq's level; null = worked out from the matrix. */
  northThreat: ThreatLevel | null;
  politicalKurdistan: string;
  politicalIraq: string;
  weather: string;
  /** Plain text of the executive summary, and its formatted copy. */
  summary: string;
  summaryHtml: string;
  items: ReportNewsItem[];
  /** All 19 governorates, in `GOVERNORATES` order. */
  governorates: GovernorateRiskEntry[];
  layout: ReportLayout;
};

export function fullMatrix(rows: GovernorateRiskEntry[] | undefined): GovernorateRiskEntry[] {
  const byKey = new Map((rows ?? []).map((row) => [row.governorate, row]));
  return GOVERNORATES.map(({ key }) => byKey.get(key) ?? { governorate: key, risk: "MODERATE", trend: "STABLE", driver: "" });
}

export function emptyDraft(kind: ReportKind, day: string): ReportDraft {
  return {
    kind,
    date: day,
    from: day,
    to: day,
    clientId: null,
    kurdistanThreat: "MODERATE",
    iraqThreat: "HIGH",
    northThreat: null,
    politicalKurdistan: "Stable",
    politicalIraq: "Acceptable",
    weather: "",
    summary: "",
    summaryHtml: "",
    items: [],
    governorates: fullMatrix([]),
    layout: EMPTY_LAYOUT,
  };
}

/** A blank story, as "+ Add story" makes it. */
export function blankStory(region: Region = "KURDISTAN", section: ReportRegion | null = null): ReportNewsItem {
  return { title: "", body: "", bodyHtml: "", url: null, region, category: null, section, places: [], manual: [] };
}

/* ---- checking a draft that came from the browser ------------------------------- */

const str = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
const oneOf = <T extends string>(value: unknown, list: readonly T[]): T | null =>
  typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : null;
const coord = (value: unknown, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;

function resolvePlaces(raw: unknown): EventPlace[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 6).flatMap((entry) => {
    const e = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
    const governorate = oneOf(e.governorate, GOVERNORATES.map((g) => g.key) as GovernorateKey[]);
    const area = str(e.area, 120).trim() || null;
    const latitude = coord(e.latitude, 28.5, 38.5);
    const longitude = coord(e.longitude, 38, 49.5);
    const pin = latitude != null && longitude != null;
    if (!governorate && !area && !pin) return [];
    return [{ governorate, area, latitude: pin ? latitude : null, longitude: pin ? longitude : null }];
  });
}

export function resolveStory(raw: unknown): ReportNewsItem | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  const body = str(e.body, 20000);
  const bodyHtml = typeof e.bodyHtml === "string" ? sanitizeRich(e.bodyHtml.slice(0, 40000)) : "";
  const url = str(e.url, 2000).trim();
  let safeUrl: string | null = null;
  if (url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") safeUrl = parsed.toString();
    } catch {
      safeUrl = null;
    }
  }
  const places = resolvePlaces(e.places);
  const first = places[0];
  return {
    title: str(e.title, 1000),
    body: bodyHtml ? richToPlain(richOrPlain(body, bodyHtml)) : body,
    bodyHtml: bodyHtml || null,
    url: safeUrl,
    region: oneOf(e.region, REGIONS) ?? "IRAQ",
    category: oneOf(e.category, REPORT_CATEGORIES) as ReportCategory | null,
    classification: oneOf(e.classification, EVENT_CLASSIFICATIONS) as EventClassification | null,
    severity: oneOf(e.severity, EVENT_SEVERITIES) as EventSeverity | null,
    shortSummary: str(e.shortSummary, 1000).trim() || null,
    governorate: first?.governorate ?? (oneOf(e.governorate, GOVERNORATES.map((g) => g.key) as GovernorateKey[]) as GovernorateKey | null),
    district: str(e.district, 120).trim() || null,
    area: first?.area ?? (str(e.area, 120).trim() || null),
    latitude: first ? first.latitude : coord(e.latitude, 28.5, 38.5),
    longitude: first ? first.longitude : coord(e.longitude, 38, 49.5),
    places,
    manual: Array.isArray(e.manual)
      ? [...new Set(e.manual.filter((f): f is ManualField => (MANUAL_FIELDS as readonly string[]).includes(f as string)))]
      : [],
    section: oneOf(e.section, REPORT_REGIONS),
    day: typeof e.day === "string" && isDay(e.day) ? e.day : null,
  };
}

export function resolveDraft(raw: unknown): ReportDraft | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const s = raw as Record<string, unknown>;
  if (!isReportKind(s.kind)) return null;
  const date = typeof s.date === "string" && isDay(s.date) ? s.date : null;
  const from = typeof s.from === "string" && isDay(s.from) ? s.from : date;
  const to = typeof s.to === "string" && isDay(s.to) ? s.to : date;
  if (!date || !from || !to) return null;
  const summaryHtml = typeof s.summaryHtml === "string" ? sanitizeRich(s.summaryHtml.slice(0, 40000)) : "";
  const summary = summaryHtml ? richToPlain(summaryHtml) : str(s.summary, 20000);
  const rows = Array.isArray(s.governorates) ? s.governorates : [];
  const governorates = fullMatrix(
    rows.flatMap((row) => {
      const r = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
      const governorate = oneOf(r.governorate, GOVERNORATES.map((g) => g.key) as GovernorateKey[]);
      if (!governorate) return [];
      return [
        {
          governorate,
          risk: oneOf(r.risk, THREAT_LEVELS) ?? "MODERATE",
          trend: (oneOf(r.trend, RISK_TRENDS) ?? "STABLE") as RiskTrend,
          driver: str(r.driver, 500).trim(),
        },
      ];
    }),
  );
  return {
    kind: s.kind,
    date,
    from,
    to,
    clientId: typeof s.clientId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(s.clientId) ? s.clientId : null,
    kurdistanThreat: oneOf(s.kurdistanThreat, THREAT_LEVELS) ?? "MODERATE",
    iraqThreat: oneOf(s.iraqThreat, THREAT_LEVELS) ?? "HIGH",
    northThreat: oneOf(s.northThreat, THREAT_LEVELS),
    politicalKurdistan: str(s.politicalKurdistan, 80).trim(),
    politicalIraq: str(s.politicalIraq, 80).trim(),
    weather: str(s.weather, 200).trim(),
    summary,
    summaryHtml,
    items: (Array.isArray(s.items) ? s.items : [])
      .slice(0, 500)
      .map(resolveStory)
      .filter((item): item is ReportNewsItem => Boolean(item)),
    governorates,
    layout: resolveLayout(s.layout),
  };
}
