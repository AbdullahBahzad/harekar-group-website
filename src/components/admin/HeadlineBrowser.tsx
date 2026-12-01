"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { Headline } from "@/lib/headlines";
import { autoFile, type AutoFiling } from "@/lib/auto-file";
import { groupSameStories } from "@/lib/story-groups";
import type { Region } from "@/lib/report-shape";
import {
  MiniMap,
  NO_NEWS_FILTERS,
  NewsFilters,
  NewsTags,
  PlaceLines,
  newsMatches,
  pinsFor,
  type NewsFilterState,
} from "@/components/news/NewsFilters";

/**
 * The news fetch panel, in the layout Harekar's IT section asked for: the
 * five filters, dates and tactical-areas map on top (shared with History —
 * see `NewsFilters`), and every fetched headline in a box with its tags, its
 * places and coordinates, a small map with the pins, and "Use".
 *
 * Tags are worked out from the headline alone, here in the browser, the
 * moment the list arrives (`autoFile` — keyword rules, no AI). When a story is
 * used, the server reads its full text and files it again, more accurately.
 */

export type SourceGroup = {
  name: string;
  defaultRegion: Region;
  headlines: Headline[];
  failed: boolean;
};

type Entry = Headline & { source: string; filing: AutoFiling; scope: Region };

export default function HeadlineBrowser({
  groups,
  checked,
  onToggle,
  onUseOne,
  onUseSelected,
  pullingUrl,
  isPulling,
}: {
  groups: SourceGroup[];
  checked: ReadonlyMap<string, unknown>;
  onToggle: (region: Region, headline: { title: string; url: string }) => void;
  onUseOne: (region: Region, headline: { title: string; url: string }) => void;
  onUseSelected: () => void;
  pullingUrl: string | null;
  isPulling: boolean;
}) {
  const t = useTranslations("admin.reports");
  const v = useTranslations("reportVocab");
  const [filters, setFilters] = useState<NewsFilterState>(NO_NEWS_FILTERS);

  const entries: Entry[] = useMemo(
    () =>
      groups.flatMap((group) =>
        group.headlines.map((headline) => {
          const filing = autoFile(headline.title, "");
          // A place named in the headline decides the scope; otherwise the
          // outlet's own region does.
          return { ...headline, source: group.name, filing, scope: filing.region ?? group.defaultRegion };
        }),
      ),
    [groups],
  );

  // The same story from several outlets is listed once, with the others named on it.
  const same = useMemo(() => groupSameStories(entries), [entries]);

  const visible = entries.filter((entry) => !same.get(entry.url)?.duplicateOf).filter((entry) =>
    newsMatches(filters, {
      scope: entry.scope,
      category: entry.filing.category,
      classification: entry.filing.classification,
      severity: entry.filing.severity,
      places: entry.filing.places ?? [],
      date: entry.date,
    }),
  );
  const failed = groups.filter((group) => group.failed && group.headlines.length === 0).map((g) => g.name);
  const pins = pinsFor(visible.map((entry) => ({ id: entry.url, title: entry.title, places: entry.filing.places ?? [] })));

  return (
    <div className="space-y-3">
      <NewsFilters
        value={filters}
        onChange={setFilters}
        pins={pins}
        summary={v("newsFilters.results", { count: visible.length })}
      />

      {failed.length > 0 && (
        <p className="text-bone/45 text-[11px]">{v("newsFilters.unavailable", { names: failed.join(", ") })}</p>
      )}

      <ul className="max-h-[36rem] space-y-2 overflow-y-auto pe-1">
        {visible.length === 0 && (
          <li className="text-bone/50 rounded-xl border border-dashed px-4 py-8 text-center text-xs">
            {v("newsFilters.none")}
          </li>
        )}
        {visible.map((entry) => {
          const f = entry.filing;
          const places = f.places ?? [];
          return (
            <li key={entry.url} className="border-bone/14 flex gap-3 rounded-xl border bg-white p-3">
              <input
                type="checkbox"
                checked={checked.has(entry.url)}
                onChange={() => onToggle(entry.scope, entry)}
                aria-label={entry.title}
                className="mt-1 min-h-4 min-w-4 cursor-pointer"
              />
              <div className="min-w-0 flex-1">
                <p className="text-bone text-sm leading-snug font-medium">{entry.title}</p>
                <p className="text-bone/50 mt-0.5 text-[11px]">
                  {entry.source}
                  {entry.date && ` | ${entry.date}`}
                </p>
                {(same.get(entry.url)?.others.length ?? 0) > 0 && (
                  <p className="text-bone/60 mt-0.5 text-[11px]">
                    {t("alsoReportedBy")}{" "}
                    {same.get(entry.url)!.others.map((other, i) => (
                      <span key={other.url}>
                        {i > 0 && ", "}
                        <a href={other.url} target="_blank" rel="noreferrer" title={other.title} className="text-gold-deep underline">
                          {other.source}
                        </a>
                      </span>
                    ))}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-1">
                  <NewsTags
                    scope={entry.scope}
                    category={f.category}
                    classification={f.classification}
                    governorates={places.map((p) => p.governorate)}
                    severity={f.severity}
                  />
                </div>
                <div className="mt-2 space-y-0.5">
                  <PlaceLines places={places} />
                </div>
              </div>
              <MiniMap places={places} />
              <button
                type="button"
                onClick={() => onUseOne(entry.scope, entry)}
                disabled={isPulling}
                className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink h-9 shrink-0 cursor-pointer self-center rounded-md border px-3 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40"
              >
                {pullingUrl === entry.url ? t("pulling") : t("useOne")}
              </button>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={onUseSelected}
        disabled={checked.size === 0 || isPulling}
        className="bg-gold text-ink hover:bg-gold-bright w-full cursor-pointer rounded-md px-4 py-2 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40"
      >
        {isPulling ? t("pulling") : t("useSelected", { count: checked.size })}
      </button>
    </div>
  );
}
