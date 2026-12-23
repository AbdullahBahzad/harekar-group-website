import type { Prisma, ReportEvent } from "@prisma/client";
import { storableRich } from "@/lib/rich-text";
import {
  EVENT_CLASSIFICATIONS,
  EVENT_SEVERITIES,
  GOVERNORATES,
  MANUAL_FIELDS,
  REGIONS,
  REPORT_REGIONS,
  type ReportRegion,
  type EventClassification,
  type EventSeverity,
  type EventPlace,
  type ManualField,
  type GovernorateKey,
  type GovernorateRiskEntry,
  type Region,
  type ReportContent,
  type ReportNewsItem,
} from "@/lib/report-shape";

/**
 * The one place a stored Daily Security Report becomes `ReportContent`.
 *
 * Every reader — console, portal, PDF, public teaser, Ask — loads reports with
 * `REPORT_WITH_EVENTS` and passes the row through `reportContentOf`, so the
 * report's items always come from its `ReportEvent` rows and never from the
 * legacy `items` array some old rows still carry in `content`.
 */
export const REPORT_WITH_EVENTS = {
  events: { orderBy: { position: "asc" } },
} as const satisfies Prisma.DailyReportInclude;

const isRegion = (value: string): value is Region =>
  (REGIONS as readonly string[]).includes(value);
const isClassification = (value: string): value is EventClassification =>
  (EVENT_CLASSIFICATIONS as readonly string[]).includes(value);
const isSeverity = (value: string): value is EventSeverity =>
  (EVENT_SEVERITIES as readonly string[]).includes(value);
const isGovernorate = (value: string): value is GovernorateKey =>
  GOVERNORATES.some((g) => g.key === value);

export function eventToItem(event: ReportEvent): ReportNewsItem {
  return {
    title: event.title,
    body: event.body,
    url: event.sourceUrl,
    region: isRegion(event.region) ? event.region : "IRAQ",
    category: event.category,
    classification:
      event.classification && isClassification(event.classification)
        ? event.classification
        : null,
    severity: event.severity && isSeverity(event.severity) ? event.severity : null,
    shortSummary: event.shortSummary,
    governorate:
      event.governorate && isGovernorate(event.governorate)
        ? event.governorate
        : null,
    district: event.district,
    area: event.area,
    latitude: event.latitude,
    longitude: event.longitude,
    places: parsePlaces(event.places),
    manual: event.manualFields.filter((field): field is ManualField =>
      (MANUAL_FIELDS as readonly string[]).includes(field),
    ),
  };
}

/**
 * The stored place list, checked entry by entry — the column is JSON, so a
 * malformed entry is dropped rather than trusted. Events saved before the
 * column existed have none; `placesOf` then falls back to the single-place
 * fields.
 */
export function parsePlaces(raw: Prisma.JsonValue | null): EventPlace[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
    const e = entry as Record<string, unknown>;
    const governorate =
      typeof e.governorate === "string" && isGovernorate(e.governorate) ? e.governorate : null;
    const area = typeof e.area === "string" && e.area.trim() ? e.area.trim() : null;
    const latitude = typeof e.latitude === "number" ? e.latitude : null;
    const longitude = typeof e.longitude === "number" ? e.longitude : null;
    if (!governorate && latitude == null && !area) return [];
    return [{ governorate, area, latitude, longitude }];
  });
}

export function reportContentOf(row: {
  content: Prisma.JsonValue;
  events: ReportEvent[];
}): ReportContent {
  const stored = (row.content ?? {}) as {
    governorates?: GovernorateRiskEntry[];
    rich?: { bodies?: unknown };
    layout?: { sections?: unknown };
  };
  // The report editor's formatted copies and section moves, so every reader
  // (portal, PDF) shows the same bold/lists and the same numbering.
  const bodies = Array.isArray(stored.rich?.bodies) ? stored.rich.bodies : [];
  const sections = Array.isArray(stored.layout?.sections) ? stored.layout.sections : [];
  return {
    items: row.events.map((event, i) => {
      const item = eventToItem(event);
      const html = typeof bodies[i] === "string" ? storableRich(item.body, bodies[i] as string) : null;
      const section = sections[i];
      return {
        ...item,
        ...(html ? { bodyHtml: html } : {}),
        ...(typeof section === "string" && (REPORT_REGIONS as readonly string[]).includes(section) ? { section: section as ReportRegion } : {}),
      };
    }),
    governorates: stored.governorates,
  };
}
