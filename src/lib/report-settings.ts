import type { PeriodKind } from "@/lib/report-periods";
import type { ThreatLevel } from "@/lib/report-shape";
import { DEFAULT_REPORT_STYLE, resolveReportStyle, type ReportStyle } from "@/lib/report-style";

/**
 * Report settings — every fixed word, number and choice in the Weekly,
 * Monthly, six-week (custom dates) and Yearly reports that is not news, so
 * Harekar can change them from the admin without a developer (client
 * request, 28 Nov 2026: "every part adjustable, Save as default / Reset").
 * The defaults are exactly what Harekar's own report files print.
 *
 * Stored as one JSON document (the `ReportSettings` row); whatever is
 * stored is laid over these defaults, so a setting added later starts at its
 * default rather than empty. The cover photo is stored beside it.
 * Client-safe: plain data and functions.
 */

export const SECTION_KEYS = [
  "SUMMARY",
  "MAP",
  "KURDISTAN",
  "NORTH",
  "WIDE",
  "AOR",
  "THREAT",
  "EMERGENCY",
  "ACRONYMS",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export type SectionSetting = { key: SectionKey; show: boolean };
export type Office = { title: string; lines: string };
export type ThreatPair = { crime: ThreatLevel; political: ThreatLevel };

export type ReportSettings = {
  /** Section order and visibility. `standard` = Weekly/Monthly, `assessment` = six-week/Yearly. */
  sections: { standard: SectionSetting[]; assessment: SectionSetting[] };
  /** Section titles as printed after their number. */
  titles: Record<SectionKey, string>;
  cover: {
    /** When a daily report leaves them empty. */
    politicalKurdistan: string;
    politicalIraq: string;
    crime: string;
    community: string;
    routes: string;
  };
  summary: {
    kurdistan: string;
    /** Used instead when the Kurdistan threat level is High or Critical. */
    kurdistanHigh: string;
    iraq: string;
    /** {client}, {aor} and {events} are filled in. */
    aor: string;
    /** The "Security trends" lines from the period's own figures. */
    showTrends: boolean;
  };
  threatTable: {
    cityLabel: string;
    northLabel: string;
    city: ThreatPair;
    aor: ThreatPair;
    kurdistan: ThreatPair;
    north: ThreatPair;
    iraq: ThreatPair;
  };
  contacts: {
    /** Harekar's emergency line on covers and the Short Summaries. */
    emergency: string;
    /** One per line. */
    emails: string;
    offices: Office[];
  };
  /** Bottom of every page; one line each. */
  footer: string;
  /**
   * Whether each report kind may print source links (Harekar, 1 Dec 2026:
   * no links on Weekly reports). Off means no links whatever the download
   * option, and web addresses inside story text are taken out too.
   */
  sourceLinks: Record<PeriodKind, boolean>;
  /** Colours, font and text size of every report PDF (see `lib/report-style.ts`). */
  style: ReportStyle;
  /** Harekar's logo on reports: a `ReportLogo` id, or null for the original. */
  harekarLogoId: string | null;
  /** Which acronyms a report prints: the whole list, or only those its stories use. */
  acronymsPrint: "all" | "used";
};

const standard: SectionSetting[] = SECTION_KEYS.map((key) => ({ key, show: true }));
const assessment: SectionSetting[] = SECTION_KEYS.filter((k) => k !== "AOR").map((key) => ({
  key,
  // The risk assessment prints the POCs on its threat-level page, unnumbered.
  show: key !== "EMERGENCY",
}));

export const DEFAULT_REPORT_SETTINGS: ReportSettings = {
  sections: { standard, assessment },
  titles: {
    SUMMARY: "GENERAL SUMMARY",
    MAP: "EVENTS - MAP",
    KURDISTAN: "SIGNIFICANT EVENTS – KURDISTAN",
    NORTH: "SIGNIFICANT EVENTS – IRAQ NORTH",
    WIDE: "SIGNIFICANT EVENTS – IRAQ WIDE",
    AOR: "SIGNIFICANT EVENTS – AREA OF OPERATIONS",
    THREAT: "THREATS LEVEL",
    EMERGENCY: "POCs / EMERGENCY NUMBERS",
    ACRONYMS: "ACRONYMS",
  },
  cover: {
    politicalKurdistan: "STABLE",
    politicalIraq: "ACCEPTABLE",
    crime: "MODERATE",
    community: "NONE",
    routes: "MODERATE",
  },
  summary: {
    kurdistan:
      "The Kurdish region of Iraq remains politically stable and in an acceptable general security situation with low crime threats and low terrorists’ threats across the region, moderate security threats exist on the southern borders of Kurdish territories.",
    kurdistanHigh:
      "The Kurdish region of Iraq remains politically stable, but the general security situation is tense, with an increased threat of attacks across the region and higher security threats on the southern borders of Kurdish territories.",
    iraq:
      "The overall security situation countrywide remains unstable with specific areas being at a high risk of terrorism activities and threats. Political, Crime, Terrorism threats trends for the period remain similar to the previous weeks with no major changes across the country.",
    aor: "{client} {aor} area security situation is like the general security conditions in the other Kurdish territories; {events}.",
    showTrends: true,
  },
  threatTable: {
    cityLabel: "ERBIL CITY",
    northLabel: "IRAQ NORTH: Mosul / Kirkuk",
    city: { crime: "LOW", political: "LOW" },
    aor: { crime: "LOW", political: "LOW" },
    kurdistan: { crime: "LOW", political: "LOW" },
    north: { crime: "HIGH", political: "MODERATE" },
    iraq: { crime: "HIGH", political: "MODERATE" },
  },
  contacts: {
    emergency: "07504457862 – 07504580092",
    emails: "operations@harekargroup.com\noperationsmanager@harekargroup.com",
    offices: [
      {
        title: "POCs / EMERGENCY NUMBERS — ERBIL",
        lines:
          "EMERGENCY 24/7\n009647504457862\nOPERATIONS@HAREKARGROUP.COM\nOPERATIONS CENTER / QRF – 24/7\n009647508886661\nOPERATIONSMANAGER@HAREKARGROUP.COM",
      },
      { title: "POCs / EMERGENCY NUMBER — SULAYMANIYAH", lines: "EMERGENCY 24/7\n009647511535912\nsulioperations@harekargroup.com" },
      { title: "POCs / EMERGENCY NUMBERS — DUHOK", lines: "EMERGENCY 24/7\n+964 750 976 3660\nDUHOK.OPERATIONS@HAREKARGROUP.COM" },
    ],
  },
  footer: "CONFIDENTIAL\nWWW.HAREKARGROUP.COM",
  sourceLinks: { WEEKLY: false, MONTHLY: true, SIXMONTH: true, YEARLY: true, CUSTOM: true },
  style: DEFAULT_REPORT_STYLE,
  harekarLogoId: null,
  acronymsPrint: "all",
};

const LEVELS = new Set(["LOW", "MODERATE", "HIGH", "CRITICAL"]);
const str = (value: unknown, fallback: string, max = 2000) =>
  typeof value === "string" ? value.slice(0, max) : fallback;
const level = (value: unknown, fallback: ThreatLevel): ThreatLevel =>
  typeof value === "string" && LEVELS.has(value) ? (value as ThreatLevel) : fallback;
const obj = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

function sectionsOf(value: unknown, fallback: SectionSetting[]): SectionSetting[] {
  if (!Array.isArray(value)) return fallback;
  const allowed = new Set(fallback.map((s) => s.key));
  const seen = new Set<string>();
  const list: SectionSetting[] = [];
  for (const entry of value) {
    const { key, show } = obj(entry);
    if (typeof key !== "string" || !allowed.has(key as SectionKey) || seen.has(key)) continue;
    seen.add(key);
    list.push({ key: key as SectionKey, show: show !== false });
  }
  // Sections missing from what was stored keep their default place at the end.
  for (const s of fallback) if (!seen.has(s.key)) list.push(s);
  return list;
}

function pair(value: unknown, fallback: ThreatPair): ThreatPair {
  const v = obj(value);
  return { crime: level(v.crime, fallback.crime), political: level(v.political, fallback.political) };
}

/** Stored settings laid over the defaults; anything missing or malformed falls back. */
export function resolveReportSettings(stored: unknown): ReportSettings {
  const d = DEFAULT_REPORT_SETTINGS;
  const s = obj(stored);
  const sections = obj(s.sections);
  const titles = obj(s.titles);
  const cover = obj(s.cover);
  const summary = obj(s.summary);
  const threat = obj(s.threatTable);
  const contacts = obj(s.contacts);
  const offices = Array.isArray(contacts.offices)
    ? contacts.offices.slice(0, 8).map((o) => ({ title: str(obj(o).title, "", 120), lines: str(obj(o).lines, "", 1000) }))
    : d.contacts.offices;
  return {
    sections: {
      standard: sectionsOf(sections.standard, d.sections.standard),
      assessment: sectionsOf(sections.assessment, d.sections.assessment),
    },
    titles: Object.fromEntries(SECTION_KEYS.map((k) => [k, str(titles[k], d.titles[k], 160) || d.titles[k]])) as Record<
      SectionKey,
      string
    >,
    cover: {
      politicalKurdistan: str(cover.politicalKurdistan, d.cover.politicalKurdistan, 60),
      politicalIraq: str(cover.politicalIraq, d.cover.politicalIraq, 60),
      crime: str(cover.crime, d.cover.crime, 60),
      community: str(cover.community, d.cover.community, 60),
      routes: str(cover.routes, d.cover.routes, 60),
    },
    summary: {
      kurdistan: str(summary.kurdistan, d.summary.kurdistan),
      kurdistanHigh: str(summary.kurdistanHigh, d.summary.kurdistanHigh),
      iraq: str(summary.iraq, d.summary.iraq),
      aor: str(summary.aor, d.summary.aor),
      showTrends: summary.showTrends !== false,
    },
    threatTable: {
      cityLabel: str(threat.cityLabel, d.threatTable.cityLabel, 80),
      northLabel: str(threat.northLabel, d.threatTable.northLabel, 80),
      city: pair(threat.city, d.threatTable.city),
      aor: pair(threat.aor, d.threatTable.aor),
      kurdistan: pair(threat.kurdistan, d.threatTable.kurdistan),
      north: pair(threat.north, d.threatTable.north),
      iraq: pair(threat.iraq, d.threatTable.iraq),
    },
    contacts: {
      emergency: str(contacts.emergency, d.contacts.emergency, 200),
      emails: str(contacts.emails, d.contacts.emails, 500),
      offices,
    },
    footer: str(s.footer, d.footer, 300),
    sourceLinks: {
      WEEKLY: obj(s.sourceLinks).WEEKLY === undefined ? d.sourceLinks.WEEKLY : obj(s.sourceLinks).WEEKLY === true,
      MONTHLY: obj(s.sourceLinks).MONTHLY === undefined ? d.sourceLinks.MONTHLY : obj(s.sourceLinks).MONTHLY === true,
      SIXMONTH: obj(s.sourceLinks).SIXMONTH === undefined ? d.sourceLinks.SIXMONTH : obj(s.sourceLinks).SIXMONTH === true,
      YEARLY: obj(s.sourceLinks).YEARLY === undefined ? d.sourceLinks.YEARLY : obj(s.sourceLinks).YEARLY === true,
      CUSTOM: obj(s.sourceLinks).CUSTOM === undefined ? d.sourceLinks.CUSTOM : obj(s.sourceLinks).CUSTOM === true,
    },
    style: resolveReportStyle(s.style),
    harekarLogoId: typeof s.harekarLogoId === "string" && s.harekarLogoId.length <= 64 && s.harekarLogoId ? s.harekarLogoId : null,
    acronymsPrint: s.acronymsPrint === "used" ? "used" : "all",
  };
}

/** Fills {client}, {aor} and {events} in the AOR summary. */
export function fillAorSummary(template: string, client: string, aor: string, events: number): string {
  const eventsText =
    events === 0
      ? "no significant events were recorded in the area during the period"
      : `${events} event${events === 1 ? " was" : "s were"} recorded in the area during the period`;
  return template.replaceAll("{client}", client).replaceAll("{aor}", aor).replaceAll("{events}", eventsText);
}
