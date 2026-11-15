"use client";

import type { LeafletPin } from "@/components/IraqLeafletMap";
import type { ReportNewsItem } from "@/lib/report-shape";
import { placesOf } from "@/lib/report-geo";
import { NewsTags, filterableOf, newsMatches, pinsFor, type NewsFilterState } from "@/components/news/NewsFilters";

/**
 * History, in the console and in the client portal, is filtered with the
 * same five filters as the fetch panel. A report is a day's set of stories,
 * so it shows when any one of its stories passes every filter — and its row
 * shows the tags of all its stories together.
 */
type DatedReport = { id: string; date: string; content: { items: ReportNewsItem[] } };

/** The stories in a report that pass every filter (all of them when none are set). */
export function matchingItems(filters: NewsFilterState, report: DatedReport): ReportNewsItem[] {
  const day = report.date.slice(0, 10);
  return report.content.items.filter((item) => newsMatches(filters, filterableOf(item, day)));
}

export function reportMatches(filters: NewsFilterState, report: DatedReport): boolean {
  return matchingItems(filters, report).length > 0;
}

/** The pins of every story that passed, across the reports shown. */
export function historyPins(filters: NewsFilterState, reports: DatedReport[]): LeafletPin[] {
  return pinsFor(
    reports.flatMap((report) =>
      matchingItems(filters, report).map((item, i) => ({
        id: `${report.id}-${i}`,
        title: `${report.date.slice(0, 10)} · ${item.title}`,
        places: placesOf(item),
      })),
    ),
  );
}

/** Each distinct tag across a report's stories, once. */
export function ReportTags({ items }: { items: ReportNewsItem[] }) {
  const uniq = <T,>(list: (T | null | undefined)[]) => [...new Set(list.filter((x): x is T => x != null))];
  const scopes = uniq(items.map((i) => i.region));
  const categories = uniq(items.map((i) => i.category));
  const types = uniq(items.map((i) => i.classification));
  const severities = uniq(items.map((i) => i.severity));
  const governorates = uniq(items.flatMap((i) => placesOf(i).map((p) => p.governorate)));

  return (
    <div className="flex flex-wrap gap-1">
      {scopes.map((s) => (
        <NewsTags key={`s-${s}`} scope={s} governorates={[]} />
      ))}
      {categories.map((c) => (
        <NewsTags key={`c-${c}`} category={c} governorates={[]} />
      ))}
      {types.map((c) => (
        <NewsTags key={`t-${c}`} classification={c} governorates={[]} />
      ))}
      <NewsTags governorates={governorates} />
      {severities.map((s) => (
        <NewsTags key={`v-${s}`} severity={s} governorates={[]} />
      ))}
    </div>
  );
}
