"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { Headline } from "@/lib/headlines";
import { autoFile, type AutoFiling } from "@/lib/auto-file";
import { groupSameStories } from "@/lib/story-groups";
import { newsRelevance, type NewsRelevance } from "@/lib/headline-relevance";
import { mentionsIraq, mentionsNearIraq } from "@/lib/places";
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

type Entry = Headline & { source: string; filing: AutoFiling; scope: Region; relevance: NewsRelevance };

/** Words of a headline an admin can block, as written (short words and digits left out). */
function blockableWords(title: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const word of title.split(/[^\p{L}\p{N}&]+/u)) {
    const key = word.toLowerCase();
    if (word.length < 3 || /^\d+$/.test(word) || STOP_WORDS.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(word);
  }
  return out.slice(0, 12);
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "from", "into", "over", "after", "amid", "about", "says", "said", "new", "its", "has",
  "have", "was", "were", "are", "will", "that", "this", "than", "more", "most", "who", "what", "how", "why", "not",
  "في", "من", "على", "الى", "إلى", "عن", "مع", "بعد", "لە", "بۆ", "لەگەڵ", "دوای", "کە", "و",
]);

export default function HeadlineBrowser({
  groups,
  checked,
  onToggle,
  onUseOne,
  onUseSelected,
  pullingUrl,
  isPulling,
  blocked = [],
  onBlockWord,
}: {
  groups: SourceGroup[];
  checked: ReadonlyMap<string, unknown>;
  onToggle: (region: Region, headline: { title: string; url: string }) => void;
  onUseOne: (region: Region, headline: { title: string; url: string }) => void;
  onUseSelected: () => void;
  pullingUrl: string | null;
  isPulling: boolean;
  /** Words admins blocked ("Words to exclude"): stories with one are hidden. */
  blocked?: string[];
  /** Blocks a word for every admin (adds it to "Words to exclude" and saves). */
  onBlockWord?: (word: string) => void;
}) {
  const t = useTranslations("admin.reports");
  const v = useTranslations("reportVocab");
  const [filters, setFilters] = useState<NewsFilterState>(NO_NEWS_FILTERS);
  // Not security news for Iraq and the Region is hidden unless asked for.
  const [showHidden, setShowHidden] = useState(false);
  const [blocking, setBlocking] = useState<string | null>(null);

  const entries: Entry[] = useMemo(
    () =>
      groups.flatMap((group) =>
        group.headlines.map((headline) => {
          const filing = autoFile(headline.title, "");
          // A place named in the headline decides the scope; otherwise the
          // outlet's own region does.
          const relevance = newsRelevance(
            headline.title,
            filing.places?.length ?? 0,
            mentionsIraq(headline.title),
            blocked,
            mentionsNearIraq(headline.title),
          );
          return { ...headline, source: group.name, filing, scope: filing.region ?? group.defaultRegion, relevance };
        }),
      ),
    [groups, blocked],
  );

  // The same story from several outlets is listed once, with the others named on it.
  const same = useMemo(() => groupSameStories(entries), [entries]);

  const listed = entries.filter((entry) => !same.get(entry.url)?.duplicateOf);
  const hiddenCount = listed.filter((entry) => !entry.relevance.relevant).length;
  const visible = listed.filter((entry) => showHidden || entry.relevance.relevant).filter((entry) =>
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

      <div className="border-bone/14 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-[#faf8f2] px-3 py-2 text-xs">
        <span className="text-bone/70">
          {hiddenCount > 0 ? t("relevance.hidden", { count: hiddenCount }) : t("relevance.noneHidden")}
        </span>
        {hiddenCount > 0 && (
          <button type="button" onClick={() => setShowHidden(!showHidden)} className="text-gold-deep cursor-pointer underline">
            {showHidden ? t("relevance.hideThem") : t("relevance.showThem")}
          </button>
        )}
      </div>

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
            <li
              key={entry.url}
              className={`border-bone/14 flex gap-3 rounded-xl border p-3 ${entry.relevance.relevant ? "bg-white" : "bg-[#f4f2ec] opacity-75"}`}
            >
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
                  {!entry.relevance.relevant && (
                    <span className="text-status-elevated ms-2">{t(`relevance.reason.${entry.relevance.reason ?? "offTopic"}`)}</span>
                  )}
                  {onBlockWord && entry.relevance.relevant && (
                    <button
                      type="button"
                      onClick={() => setBlocking(blocking === entry.url ? null : entry.url)}
                      aria-expanded={blocking === entry.url}
                      className="hover:text-status-critical ms-2 cursor-pointer underline"
                    >
                      {t("relevance.notUseful")}
                    </button>
                  )}
                </p>
                {blocking === entry.url && onBlockWord && (
                  <div className="border-bone/14 mt-2 rounded-lg border bg-[#faf8f2] p-2">
                    <p className="text-bone/70 text-[11px]">{t("relevance.blockHint")}</p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {blockableWords(entry.title).map((word) => (
                        <button
                          key={word}
                          type="button"
                          onClick={() => {
                            onBlockWord(word);
                            setBlocking(null);
                          }}
                          className="border-bone/20 hover:border-status-critical hover:text-status-critical cursor-pointer rounded-full border bg-white px-2 py-0.5 text-[11px]"
                        >
                          {word}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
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
