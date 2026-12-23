import {
  GOVERNORATE_REPORT_REGION,
  REPORT_REGIONS,
  type ReportNewsItem,
  type ReportRegion,
} from "@/lib/report-shape";
import { placesOf } from "@/lib/report-geo";

/**
 * The order a report's events are printed in, and their numbers.
 *
 * Three sections only — Kurdistan Region of Iraq, Iraq North, Iraq Wide — each
 * story under the region of the first place it names, in the analyst's own
 * order within each; a region with no stories is left out. Numbers run 1, 2,
 * 3… down that printed order, and the PDF, the portal and every event map all
 * number from here, so "event 4" means the same event everywhere.
 *
 * Client-safe: no server imports.
 */

export type NumberedEvent = { number: number; item: ReportNewsItem };
export type ReportSection = { region: ReportRegion; events: NumberedEvent[] };

/**
 * Which of the three sections a story belongs in. Its first place decides;
 * a story with no place goes under Iraq Wide — unless it was scoped to
 * Kurdistan, which is itself a place.
 */
export function reportRegionOf(item: ReportNewsItem): ReportRegion {
  // Dragged into a section in the report editor: that section.
  if (item.section) return item.section;
  const governorate = placesOf(item).find((place) => place.governorate)?.governorate;
  if (governorate) return GOVERNORATE_REPORT_REGION[governorate] ?? "IRAQ_WIDE";
  return item.region === "KURDISTAN" ? "KURDISTAN_REGION" : "IRAQ_WIDE";
}

export function orderReportEvents(items: ReportNewsItem[]): {
  sections: ReportSection[];
  /** Every event, in printed order. */
  numbered: NumberedEvent[];
} {
  let next = 1;
  const sections = REPORT_REGIONS.map((region) => ({
    region,
    items: items.filter((item) => reportRegionOf(item) === region),
  }))
    .filter((section) => section.items.length > 0)
    .map(({ region, items: sectionItems }) => ({
      region,
      events: sectionItems.map((item) => ({ number: next++, item })),
    }));

  return { sections, numbered: sections.flatMap((section) => section.events) };
}
