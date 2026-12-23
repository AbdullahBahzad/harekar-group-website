/**
 * The vocabulary of a daily report, shared by the browser and the server.
 *
 * Split out of `reports.ts` because that module reaches for `node:dns` and the
 * Anthropic SDK at import time. `ReportConsole` is a client component and needs
 * these constants to render its selects — importing them from `reports.ts`
 * pulled the whole server-only drafting path into the browser bundle, which
 * does not resolve and takes the reports station down with it.
 *
 * Nothing here may import anything server-only. That is the entire point.
 */

export const THREAT_LEVELS = ["LOW", "MODERATE", "HIGH", "CRITICAL"] as const;
export type ThreatLevel = (typeof THREAT_LEVELS)[number];

export const REGIONS = ["KURDISTAN", "IRAQ"] as const;
export type Region = (typeof REGIONS)[number];

/**
 * The five sections every Daily Security Report is organised into, in the
 * order the report prints them. Mirrors the `ReportCategory` database enum.
 */
export const REPORT_CATEGORIES = [
  "SECURITY",
  "ECONOMIC",
  "MINISTERIAL",
  "GOVERNANCE_POLITICAL",
  "LOCAL_INTERNATIONAL",
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

/**
 * What kind of event it was: the security abbreviations from the report's
 * own acronym list (IED, SAF, IDF, RTA, C-PERS …), as the client asked, plus
 * four plain types for common news that has no abbreviation, and "General
 * news" for everything else. Event maps and filters key off these. Stored as
 * plain text, so adding a value needs no migration, only a label.
 *
 * `C_PERS` is written with an underscore here (C-PERS when shown) so it is
 * safe as a translation key.
 */
export const EVENT_CLASSIFICATIONS = [
  "IED",
  "AVIED",
  "APIED",
  "UVIED",
  "EFP",
  "SVBIED",
  "PBIED",
  "BBIED",
  "SVEST",
  "SAF",
  "DBS",
  "HMG",
  "HG",
  "RPG",
  "ATGW",
  "IDF",
  "IRL",
  "SAFIRE",
  "CPX",
  "RTA",
  "C_PERS",
  "EOD",
  // The rest of the report's ACRONYMS page (client, 29 Nov 2026).
  "AQIZAM",
  "AO",
  "APC",
  "AQ",
  "AT",
  "BXP",
  "CP",
  "CLC",
  "COP",
  "CET",
  "DOD",
  "DOS",
  "ECP",
  "FOM",
  "GOI",
  "HCN",
  "HME",
  "HVT",
  "IDP",
  "IOC",
  "IS",
  "ISIS",
  "IA",
  "ISF",
  "ISIL",
  "IZ",
  "KIA",
  "MIA",
  "MOD",
  "MOI",
  "MOO",
  "MOT",
  "MSR",
  "NGO",
  "OCG",
  "OPF",
  "PMF",
  "POI",
  "POO",
  "PSC",
  "PSD",
  "PJAK",
  "PKK",
  "SF",
  "TCP",
  "VCP",
  "ARREST",
  "PROTEST",
  "NATURAL_DISASTER",
  "POLITICAL",
  "GENERAL",
] as const;
export type EventClassification = (typeof EVENT_CLASSIFICATIONS)[number];

/** How serious an event is — Conterra's Low / Medium / High scale. */
export const EVENT_SEVERITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export type EventSeverity = (typeof EVENT_SEVERITIES)[number];

/**
 * One event in a daily report — a `ReportEvent` row, in the shape the console,
 * the PDF and the portal all read. The weekly, monthly and six-week reports are
 * built from these same rows, so everything past `region` is what lets them
 * group by category and plot on a map.
 *
 * The extra fields are optional because AI drafts and headline pulls start
 * without them and the operator fills them in; events migrated from reports
 * filed before categories existed have no category at all.
 */
/** One place a story names: a map pin, at the town or the governorate capital. */
export type EventPlace = {
  governorate: GovernorateKey | null;
  /** Town, neighbourhood or site; null when only the governorate is known. */
  area: string | null;
  /** Exact pin; null means "use the governorate capital". */
  latitude: number | null;
  longitude: number | null;
};

/** Details an operator can enter by hand — what `manual` lists. */
export const MANUAL_FIELDS = [
  "region",
  "category",
  "classification",
  "severity",
  "governorate",
  "area",
  "latitude",
  "longitude",
] as const;
export type ManualField = (typeof MANUAL_FIELDS)[number];

export type ReportNewsItem = {
  title: string;
  body: string;
  url: string | null;
  region: Region;
  category?: ReportCategory | null;
  classification?: EventClassification | null;
  severity?: EventSeverity | null;
  /** One or two sentences for the "Short Summaries of Major Events in Kurdistan" section. */
  shortSummary?: string | null;
  governorate?: GovernorateKey | null;
  district?: string | null;
  /** Town, neighbourhood or site — the most specific place named. */
  area?: string | null;
  /** Exact pin, when known. Without it the map places the event at its governorate. */
  latitude?: number | null;
  longitude?: number | null;
  /** Every place named (first = the fields above). Empty = "No location". */
  places?: EventPlace[];
  /** Details entered or corrected by hand. */
  manual?: ManualField[];
  /**
   * The review editor's formatted copy of `body` (bold, italic…, see
   * `lib/rich-text.ts`). Editor only: every other reader uses `body`.
   */
  bodyHtml?: string | null;
  /**
   * The section the story was dragged into in the report editor; null or
   * absent = the section its place decides (`report-order.ts`).
   */
  section?: ReportRegion | null;
  /** Period reports: the day the story was reported (YYYY-MM-DD). */
  day?: string | null;
};

/**
 * The direction a governorate's risk rating has moved since the prior
 * report — orthogonal to the rating itself, the same way `MarkerSeverity`
 * and `MarkerAccess` vary independently on the intelligence map.
 */
export const RISK_TRENDS = ["RISING", "STABLE", "EASING"] as const;
export type RiskTrend = (typeof RISK_TRENDS)[number];

/**
 * Iraq's 19 governorates, grouped the way the report's own regional
 * sections read — Baghdad and Basra stand alone, the rest cluster into
 * central, southern, northern and the Kurdistan Region.
 */
export const REGION_GROUPS = [
  "BAGHDAD",
  "CENTRAL",
  "SOUTHERN",
  "BASRA",
  "NORTHERN",
  "KURDISTAN_REGION",
] as const;
export type RegionGroup = (typeof REGION_GROUPS)[number];

export const GOVERNORATES = [
  { key: "BAGHDAD", group: "BAGHDAD" },
  { key: "WASIT", group: "CENTRAL" },
  { key: "SALAH_AL_DIN", group: "CENTRAL" },
  { key: "DIYALA", group: "CENTRAL" },
  { key: "ANBAR", group: "CENTRAL" },
  { key: "BABIL", group: "CENTRAL" },
  { key: "KARBALA", group: "CENTRAL" },
  { key: "NAJAF", group: "SOUTHERN" },
  { key: "QADISIYAH", group: "SOUTHERN" },
  { key: "MUTHANNA", group: "SOUTHERN" },
  { key: "DHI_QAR", group: "SOUTHERN" },
  { key: "MAYSAN", group: "SOUTHERN" },
  { key: "BASRA", group: "BASRA" },
  { key: "NINAWA", group: "NORTHERN" },
  { key: "KIRKUK", group: "NORTHERN" },
  { key: "ERBIL", group: "KURDISTAN_REGION" },
  { key: "SULAYMANIYAH", group: "KURDISTAN_REGION" },
  { key: "DUHOK", group: "KURDISTAN_REGION" },
  { key: "HALABJA", group: "KURDISTAN_REGION" },
] as const satisfies { key: string; group: RegionGroup }[];
export type GovernorateKey = (typeof GOVERNORATES)[number]["key"];

/**
 * The only section titles in the Daily Security Report and the Short
 * Summaries (client request, 28 Nov 2026): every story goes under the region
 * its place is in. Kurdistan Region and Iraq North are listed below; every
 * other governorate, and a story with no place, is Iraq Wide.
 */
export const REPORT_REGIONS = ["KURDISTAN_REGION", "IRAQ_NORTH", "IRAQ_WIDE"] as const;
export type ReportRegion = (typeof REPORT_REGIONS)[number];

export const GOVERNORATE_REPORT_REGION: Partial<Record<GovernorateKey, ReportRegion>> = {
  ERBIL: "KURDISTAN_REGION",
  SULAYMANIYAH: "KURDISTAN_REGION",
  DUHOK: "KURDISTAN_REGION",
  HALABJA: "KURDISTAN_REGION",
  NINAWA: "IRAQ_NORTH",
  KIRKUK: "IRAQ_NORTH",
  SALAH_AL_DIN: "IRAQ_NORTH",
  // Diyala is not North Iraq (client, 29 Nov 2026): it files under Iraq Wide.
};

/** One row of the governorate risk matrix. */
export type GovernorateRiskEntry = {
  governorate: GovernorateKey;
  risk: ThreatLevel;
  trend: RiskTrend;
  /** What is driving the rating — the "why", one or two sentences. */
  driver: string;
};

/**
 * A report's content as every reader sees it.
 *
 * `items` comes from the report's `ReportEvent` rows (see `report-load.ts`),
 * not from the `DailyReport.content` JSON column — that column now stores only
 * the governorate matrix. Reports filed before events had their own table were
 * copied into it by the `report_events` migration.
 */
export type ReportContent = {
  items: ReportNewsItem[];
  /**
   * Optional: reports saved before this matrix existed have none, and an
   * analyst may still choose to skip it for a quiet week.
   */
  governorates?: GovernorateRiskEntry[];
};

/**
 * A stored report as the console reads it back.
 *
 * Lives here rather than beside the component that renders it because the
 * server reads this shape too — `lib/dashboard-reports.ts` was importing it
 * from `ReportConsole`, a `"use client"` module, which pointed the dependency
 * the wrong way round: a server-only data function should not name a client
 * component to describe its own return type. Type-only imports erase at
 * compile time so nothing shipped, but the next person to add a runtime import
 * on that line would have pulled the whole console into the server bundle.
 *
 * The dates are strings, not `Date`s: these rows cross into a client component,
 * and a `Date` cannot make that trip.
 */
export type ConsoleReport = {
  id: string;
  date: string;
  kurdistanThreat: ThreatLevel;
  iraqThreat: ThreatLevel;
  politicalKurdistan: string | null;
  politicalIraq: string | null;
  weather: string | null;
  /** The analyst's overview paragraph — see the field's own doc on the model. */
  executiveSummary: string | null;
  /** The editor's formatted copy of `executiveSummary`; only the console's "Edit" loads it. */
  executiveSummaryHtml?: string | null;
  content: ReportContent;
  /** The report editor's layout (`ReportLayout` in `report-design.ts`); only "Edit" loads it. */
  layout?: unknown;
  createdAt: string;
  updatedAt: string;
  createdByName: string | null;
};

export type RawNewsInput = {
  url: string;
  notes: string;
  region: Region;
};
