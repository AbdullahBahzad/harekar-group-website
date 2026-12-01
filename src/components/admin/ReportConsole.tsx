"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { setLearned, type LearnedTerm } from "@/lib/learned";
import { useFormStatus } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/admin-format";
import Panel from "@/components/admin/Panel";
import EventEditor from "@/components/admin/EventEditor";
import ReportExport from "@/components/admin/ReportExport";
import HeadlineBrowser from "@/components/admin/HeadlineBrowser";
import dynamic from "next/dynamic";
import { NO_NEWS_FILTERS, NewsFilters, filtersActive, type NewsFilterState } from "@/components/news/NewsFilters";
import { ReportTags, historyPins, matchingItems } from "@/components/news/ReportHistory";

// Leaflet touches `window` at import time.
const ReportEventMap = dynamic(() => import("@/components/portal/ReportEventMap"), { ssr: false });
import { Link } from "@/i18n/navigation";
import {
  generateReportDraft,
  saveReport,
  deleteReport,
  sendReportEmail,
  fetchAllSourceHeadlines,
  pullHeadlineItems,
  addReportSource,
  deleteReportSource,
  type SourceHeadlines,
  type CombinedSource,
  fetchKeywordHeadlines,
  saveNewsWatchlist,
  type NewsWatchlistSettings,
  type KeywordFetchResult,
  type SendReportEmailState,
} from "@/app/[locale]/admin/sources/actions";
/*
 * From `report-shape`, not `reports`: this is a client component, and
 * `reports.ts` reaches for `node:dns` and the Anthropic SDK at import time.
 * The action imports above are safe regardless — "use server" strips
 * everything but the callable reference from the client bundle no matter
 * what that action's own module imports internally.
 */
import {
  REGIONS,
  THREAT_LEVELS,
  RISK_TRENDS,
  GOVERNORATES,
  REGION_GROUPS,
} from "@/lib/report-shape";
import { inIraq, placesOf } from "@/lib/report-geo";
import type {
  ConsoleReport,
  Region,
  ReportNewsItem,
  ThreatLevel,
  RiskTrend,
  GovernorateKey,
} from "@/lib/report-shape";

// Re-exported so existing importers of this component keep working; the type
// itself now lives in `report-shape`, which the server may safely import.
export type { ConsoleReport };

type SourceRow = { key: string; url: string; notes: string; region: Region };

const EMPTY_WATCHLIST: NewsWatchlistSettings = {
  includeKeywords: [],
  excludeKeywords: [],
  sourceUrls: [],
  searchArticles: false,
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

function newRow(region: Region = "KURDISTAN"): SourceRow {
  return { key: crypto.randomUUID(), url: "", notes: "", region };
}

/**
 * The reports station.
 *
 * Two steps, deliberately not one: sources go in on the left, and nothing
 * reaches the database until the analyst has reviewed and edited what came
 * back on the right. Claude drafts the write-up; approving it stays a
 * separate, explicit act.
 */
const NO_LEARNED: LearnedTerm[] = [];

export default function ReportConsole({
  reports,
  canGenerate,
  sources: reportSources,
  // A page loaded before the deploy that added keyword fetching renders this
  // component without the prop; an empty setup keeps it working until reload.
  watchlist = EMPTY_WATCHLIST,
  clients = [],
  learned = NO_LEARNED,
}: {
  reports: ConsoleReport[];
  canGenerate: boolean;
  /** The shared keyword-fetching setup — see `NewsWatchlist`. */
  watchlist?: NewsWatchlistSettings;
  /** The built-in eleven plus whatever an operator has added — see `report-sources-db.ts`. */
  sources: CombinedSource[];
  /** Report clients, for the client-logo option on PDF downloads. */
  clients?: { id: string; name: string; hasLogo: boolean }[];
  /** What the auto-filing learned from analysts' corrections — see `learned.ts`. */
  learned?: LearnedTerm[];
}) {
  // The browser files headlines too (the fetch list, "Auto-fill"), with the same lessons as the server.
  setLearned(learned);
  const t = useTranslations("admin");
  const v = useTranslations("reportVocab");
  const locale = useLocale();
  const [sources, setSources] = useState<SourceRow[]>([newRow()]);
  const [draftItems, setDraftItems] = useState<ReportNewsItem[] | null>(null);
  /*
   * A key under `admin`, not the raw `Error.message`. Next redacts
   * server-action errors before they reach the browser in production, so the
   * raw message was never showable anyway — and this one translates.
   */
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  /** The day of the saved report loaded into the editor, if one is. */
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const [historyFilters, setHistoryFilters] = useState<NewsFilterState>(NO_NEWS_FILTERS);
  const [historyMapId, setHistoryMapId] = useState<string | null>(null);
  /** The client whose logo goes on downloaded PDFs; "" for none. */
  const [pdfClient, setPdfClient] = useState("");
  const clientQuery = pdfClient ? `client=${encodeURIComponent(pdfClient)}` : "";
  const [isPending, startTransition] = useTransition();

  // Kept separate from `isPending` above: fetching or pulling headlines
  // should not disable Save/Delete elsewhere on the page, and vice versa.
  const [headlineGroups, setHeadlineGroups] = useState<
    SourceHeadlines[] | null
  >(null);
  const [checkedHeadlines, setCheckedHeadlines] = useState<
    Map<string, { title: string; url: string; region: Region }>
  >(new Map());
  const [isFetchingHeadlines, startHeadlinesTransition] = useTransition();
  const [isPullingHeadlines, startPullTransition] = useTransition();
  // Which single headline's one-click "Use" button is in flight, if any —
  // separate from `checkedHeadlines`, which drives the batch flow instead.
  const [pullingUrl, setPullingUrl] = useState<string | null>(null);

  // Which of `reportSources` to include the next time headlines are
  // fetched — "fetch only Channel8" is just this set holding one url.
  // Starts with everything selected, matching the old always-fetch-all
  // behaviour by default.
  const [selectedSourceUrls, setSelectedSourceUrls] = useState<Set<string>>(
    () =>
      new Set(
        watchlist.sourceUrls.length > 0
          ? watchlist.sourceUrls
          : reportSources.map((source) => source.url),
      ),
  );

  // Keyword fetching: the shared saved setup, editable here before saving.
  const [includeKeywords, setIncludeKeywords] = useState<string[]>(watchlist.includeKeywords);
  const [excludeKeywords, setExcludeKeywords] = useState<string[]>(watchlist.excludeKeywords);
  const [searchArticles, setSearchArticles] = useState(watchlist.searchArticles);
  const [keywordStats, setKeywordStats] = useState<Omit<KeywordFetchResult, "groups"> | null>(null);
  const [watchlistSaved, setWatchlistSaved] = useState(false);
  const [isSavingWatchlist, startSaveWatchlist] = useTransition();

  // The "add a source" form, and pending state for both add and delete.
  const [showAddSource, setShowAddSource] = useState(false);
  const [newSourceName, setNewSourceName] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [newSourceRegion, setNewSourceRegion] = useState<Region>("IRAQ");
  const [isManagingSources, startManageSourcesTransition] = useTransition();

  const [date, setDate] = useState(today());
  const [kurdistanThreat, setKurdistanThreat] =
    useState<ThreatLevel>("MODERATE");
  const [iraqThreat, setIraqThreat] = useState<ThreatLevel>("HIGH");
  const [politicalKurdistan, setPoliticalKurdistan] = useState("Stable");
  const [politicalIraq, setPoliticalIraq] = useState("Acceptable");
  const [weather, setWeather] = useState("");
  const [executiveSummary, setExecutiveSummary] = useState("");

  type GovernorateRow = { risk: ThreatLevel; trend: RiskTrend; driver: string };
  const [governorateMatrix, setGovernorateMatrix] = useState<
    Record<GovernorateKey, GovernorateRow>
  >(() =>
    Object.fromEntries(
      GOVERNORATES.map(({ key }) => [
        key,
        { risk: "MODERATE", trend: "STABLE", driver: "" },
      ]),
    ) as Record<GovernorateKey, GovernorateRow>,
  );
  function updateGovernorate(key: GovernorateKey, patch: Partial<GovernorateRow>) {
    setGovernorateMatrix((matrix) => ({
      ...matrix,
      [key]: { ...matrix[key], ...patch },
    }));
  }

  function updateSource(key: string, patch: Partial<SourceRow>) {
    setSources((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function handleGenerate() {
    setErrorKey(null);
    const formData = new FormData();
    for (const row of sources) {
      formData.append("itemUrl", row.url);
      formData.append("itemNotes", row.notes);
      formData.append("itemRegion", row.region);
    }
    startTransition(async () => {
      try {
        const items = await generateReportDraft(formData);
        setDraftItems(items);
      } catch {
        setErrorKey("reports.generationFailed");
      }
    });
  }

  /**
   * Pulls today's candidate headlines from whichever sources are checked in
   * the picker below — every source by default, matching the old
   * always-fetch-all behaviour, or just the ones left selected.
   */
  /** Fetches only the headlines matching the keywords on screen. */
  function handleKeywordFetch() {
    if (selectedSourceUrls.size === 0) return;
    setErrorKey(null);
    startHeadlinesTransition(async () => {
      try {
        const result = await fetchKeywordHeadlines({
          includeKeywords,
          excludeKeywords,
          sourceUrls: Array.from(selectedSourceUrls),
          searchArticles,
        });
        setHeadlineGroups(result.groups);
        setKeywordStats({
          scanned: result.scanned,
          articlesSearched: result.articlesSearched,
          articleCapReached: result.articleCapReached,
        });
        setCheckedHeadlines(new Map());
      } catch {
        setErrorKey("reports.headlinesFailed");
      }
    });
  }

  /** Saves keywords, sources and deep search as the shared setup. */
  function handleSaveWatchlist() {
    const formData = new FormData();
    for (const keyword of includeKeywords) formData.append("include", keyword);
    for (const keyword of excludeKeywords) formData.append("exclude", keyword);
    for (const url of selectedSourceUrls) formData.append("source", url);
    if (searchArticles) formData.set("searchArticles", "1");
    startSaveWatchlist(async () => {
      try {
        await saveNewsWatchlist(formData);
        setWatchlistSaved(true);
        setTimeout(() => setWatchlistSaved(false), 3000);
      } catch {
        setErrorKey("common.saveFailed");
      }
    });
  }

  function handleFetchHeadlines() {
    if (selectedSourceUrls.size === 0) return;
    setErrorKey(null);
    setKeywordStats(null);
    startHeadlinesTransition(async () => {
      try {
        const groups = await fetchAllSourceHeadlines(
          Array.from(selectedSourceUrls),
        );
        setHeadlineGroups(groups);
        setCheckedHeadlines(new Map());
      } catch {
        setErrorKey("reports.headlinesFailed");
      }
    });
  }

  function toggleSourceSelected(url: string) {
    setSelectedSourceUrls((prev) => {
      const next = new Set(prev);
      if (next.has(url)) next.delete(url);
      else next.add(url);
      return next;
    });
  }

  /** "Fetch only this one" — replaces the whole selection with a single source. */
  function handleFetchOneSource(url: string) {
    setSelectedSourceUrls(new Set([url]));
    setErrorKey(null);
    startHeadlinesTransition(async () => {
      try {
        const groups = await fetchAllSourceHeadlines([url]);
        setHeadlineGroups(groups);
        setCheckedHeadlines(new Map());
      } catch {
        setErrorKey("reports.headlinesFailed");
      }
    });
  }

  function handleAddSource() {
    setErrorKey(null);
    const formData = new FormData();
    formData.set("name", newSourceName);
    formData.set("url", newSourceUrl);
    formData.set("defaultRegion", newSourceRegion);
    startManageSourcesTransition(async () => {
      try {
        await addReportSource(formData);
        setNewSourceName("");
        setNewSourceUrl("");
        setShowAddSource(false);
      } catch {
        setErrorKey("reports.addSourceFailed");
      }
    });
  }

  function handleDeleteSource(id: string) {
    setErrorKey(null);
    const formData = new FormData();
    formData.set("id", id);
    startManageSourcesTransition(async () => {
      try {
        await deleteReportSource(formData);
      } catch {
        setErrorKey("reports.deleteSourceFailed");
      }
    });
  }



  function toggleHeadline(defaultRegion: Region, headline: { title: string; url: string }) {
    setCheckedHeadlines((prev) => {
      const next = new Map(prev);
      if (next.has(headline.url)) {
        next.delete(headline.url);
      } else {
        next.set(headline.url, { ...headline, region: defaultRegion });
      }
      return next;
    });
  }


  /**
   * Fetches each checked story's own text and drops it straight into the
   * review panel as a ready-to-edit item — no `ANTHROPIC_API_KEY` required.
   * Appends to whatever is already in the review panel, same as
   * `handleAddManualItem`, so this can be combined with AI-drafted or
   * hand-written items in one report.
   */
  function handleUseSelectedHeadlines() {
    if (checkedHeadlines.size === 0) return;
    setErrorKey(null);
    startPullTransition(async () => {
      try {
        const items = await pullHeadlineItems(
          Array.from(checkedHeadlines.values()),
        );
        setDraftItems((prev) => [...(prev ?? []), ...items]);
        setCheckedHeadlines(new Map());
      } catch {
        setErrorKey("reports.pullFailed");
      }
    });
  }

  /**
   * The one-click path for "just this one": no checkbox, no batch button —
   * pull this single story straight into the review panel.
   */
  function handleUseOneHeadline(
    defaultRegion: Region,
    headline: { title: string; url: string },
  ) {
    setErrorKey(null);
    setPullingUrl(headline.url);
    startPullTransition(async () => {
      try {
        const items = await pullHeadlineItems([
          { ...headline, region: defaultRegion },
        ]);
        setDraftItems((prev) => [...(prev ?? []), ...items]);
      } catch {
        setErrorKey("reports.pullFailed");
      } finally {
        setPullingUrl(null);
      }
    });
  }

  /**
   * Opens the review panel with a blank item instead of an AI draft.
   *
   * The Claude-drafting step needs `ANTHROPIC_API_KEY`, which is optional —
   * a report is otherwise just the same structured text it always was, so an
   * operator without a key configured can still write items by hand, exactly
   * as before the console automated the writing. Mixing the two is fine:
   * this appends to whatever is already in the review panel, AI-drafted or
   * not.
   */
  function handleAddManualItem() {
    setErrorKey(null);
    setDraftItems((items) => [
      ...(items ?? []),
      { title: "", body: "", url: null, region: "KURDISTAN", category: null },
    ]);
  }

  function updateDraftItem(index: number, patch: Partial<ReportNewsItem>) {
    setDraftItems((items) =>
      items
        ? items.map((item, i) => (i === index ? { ...item, ...patch } : item))
        : items,
    );
  }

  function handleSave() {
    if (!draftItems || draftItems.length === 0) return;
    setErrorKey(null);

    // Every event is filed under one of the report's five sections.
    if (draftItems.some((item) => !item.category)) {
      setErrorKey("reports.categoryRequired");
      return;
    }
    // A map pin needs both coordinates, inside Iraq — the server refuses
    // anything else, so say which problem it is rather than "Save failed".
    const badPin = draftItems.some((item) =>
      placesOf(item).some((place) => {
        const hasLat = place.latitude != null;
        const hasLng = place.longitude != null;
        if (!hasLat && !hasLng) return false;
        return !(hasLat && hasLng && inIraq(place.latitude!, place.longitude!));
      }),
    );
    if (badPin) {
      setErrorKey("reports.pinOutsideIraq");
      return;
    }

    // A day has one report: saving onto a day that already has one replaces
    // it, so that only happens once the operator has said so.
    const replacing = reports.some((report) => report.date.slice(0, 10) === date);
    // Saving an opened report back onto its own day is the point of editing
    // it, so that needs no second question.
    if (
      replacing &&
      date !== editingDate &&
      !window.confirm(
        t("reports.replaceConfirm", {
          date: formatDate(new Date(`${date}T00:00:00Z`), locale, {
            year: "numeric",
            month: "long",
            day: "numeric",
            timeZone: "UTC",
          }),
        }),
      )
    ) {
      return;
    }

    const formData = new FormData();
    formData.set("date", date);
    if (replacing) formData.set("replaceExisting", "1");
    formData.set("kurdistanThreat", kurdistanThreat);
    formData.set("iraqThreat", iraqThreat);
    formData.set("politicalKurdistan", politicalKurdistan);
    formData.set("politicalIraq", politicalIraq);
    formData.set("weather", weather);
    formData.set("executiveSummary", executiveSummary);
    // Always all 19, in `GOVERNORATES` order — position is how the action
    // matches each value back to its governorate; see `readGovernorateMatrix`.
    for (const { key } of GOVERNORATES) {
      const row = governorateMatrix[key];
      formData.append("govRisk", row.risk);
      formData.append("govTrend", row.trend);
      formData.append("govDriver", row.driver);
    }
    for (const item of draftItems) {
      formData.append("finalTitle", item.title);
      formData.append("finalBody", item.body);
      formData.append("finalUrl", item.url ?? "");
      formData.append("finalRegion", item.region);
      formData.append("finalCategory", item.category ?? "");
      formData.append("finalClassification", item.classification ?? "");
      formData.append("finalSeverity", item.severity ?? "");
      formData.append("finalSummary", item.shortSummary ?? "");
      formData.append("finalGovernorate", item.governorate ?? "");
      formData.append("finalDistrict", item.district ?? "");
      formData.append("finalArea", item.area ?? "");
      formData.append("finalLat", item.latitude == null ? "" : String(item.latitude));
      formData.append("finalLng", item.longitude == null ? "" : String(item.longitude));
      formData.append("finalPlaces", JSON.stringify(placesOf(item)));
      formData.append("finalManual", JSON.stringify(item.manual ?? []));
    }

    startTransition(async () => {
      try {
        const result = await saveReport(formData);
        if (result.status === "exists") {
          // Someone saved this day after the page loaded; nothing was written.
          setErrorKey("reports.replaceRefused");
          return;
        }
        setDraftItems(null);
        setEditingDate(null);
        setSources([newRow()]);
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 4000);
      } catch {
        setErrorKey("common.saveFailed");
      }
    });
  }

  /** Loads a saved report into the review panel, to change and save over itself. */
  function handleEdit(report: ConsoleReport) {
    setErrorKey(null);
    const day = report.date.slice(0, 10);
    setEditingDate(day);
    setDate(day);
    setKurdistanThreat(report.kurdistanThreat);
    setIraqThreat(report.iraqThreat);
    setPoliticalKurdistan(report.politicalKurdistan ?? "");
    setPoliticalIraq(report.politicalIraq ?? "");
    setWeather(report.weather ?? "");
    setExecutiveSummary(report.executiveSummary ?? "");
    const saved = new Map((report.content.governorates ?? []).map((row) => [row.governorate, row]));
    setGovernorateMatrix(
      Object.fromEntries(
        GOVERNORATES.map(({ key }) => {
          const row = saved.get(key);
          return [key, row ? { risk: row.risk, trend: row.trend, driver: row.driver } : { risk: "MODERATE", trend: "STABLE", driver: "" }];
        }),
      ) as Record<GovernorateKey, GovernorateRow>,
    );
    setDraftItems(report.content.items.map((item) => ({ ...item, places: placesOf(item) })));
    document.getElementById("report-review")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleDelete(id: string) {
    startTransition(async () => {
      const formData = new FormData();
      formData.set("id", id);
      await deleteReport(formData);
    });
  }

  const [emailOpenId, setEmailOpenId] = useState<string | null>(null);
  const shownReports = reports
    .map((report) => ({ report, items: matchingItems(historyFilters, report) }))
    .filter((row) => row.items.length > 0 || !filtersActive(historyFilters));

  return (
    <div className="space-y-5">
      {!canGenerate && (
        <p className="border-status-elevated/40 bg-status-elevated/10 text-status-elevated border px-4 py-2 text-xs">
          {t("reports.previewNotice")}
        </p>
      )}

      {errorKey && (
        <p className="border-status-critical/40 bg-status-critical/10 text-status-critical border px-4 py-2 text-sm">
          {t(errorKey)}
        </p>
      )}

      {savedNotice && (
        <p className="border-status-clear/40 bg-status-clear/10 text-status-clear border px-4 py-2 text-xs">
          {t("reports.savedNotice")}
        </p>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        {/* ---- sources --------------------------------------------------- */}
        <Panel
          label={t("reports.sources")}
          action={
            <span className="text-bone/56 text-xs">
              {t("reports.itemCount", { count: sources.length })}
            </span>
          }
        >
          <div className="space-y-4 p-5">
            {/*
             * Which sources the next fetch covers, and a jump-to-source link
             * for each. Selecting a story stays a human decision (see
             * `reports.ts`) — this only decides which front pages get
             * checked, same as the checklist below only decides which of
             * their stories get looked at.
             */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1.5">
                {reportSources.map((source) => {
                  const isSelected = selectedSourceUrls.has(source.url);
                  return (
                    <span
                      key={source.url}
                      className={`flex items-center gap-1 border py-1 pe-1 ps-2 text-[11px] transition-colors ${
                        isSelected
                          ? "border-gold/40 text-gold-deep"
                          : "border-bone/12 text-bone/40"
                      }`}
                    >
                      <label className="flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSourceSelected(source.url)}
                          className="cursor-pointer"
                        />
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="hover:underline"
                        >
                          {source.name}
                        </a>
                      </label>
                      <button
                        type="button"
                        onClick={() => handleFetchOneSource(source.url)}
                        disabled={isFetchingHeadlines}
                        title={t("reports.fetchOnlyThis")}
                        className="text-bone/30 hover:text-gold-deep cursor-pointer px-1 disabled:cursor-not-allowed"
                      >
                        ⟳
                      </button>
                      {source.custom && source.id && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSource(source.id!)}
                          disabled={isManagingSources}
                          title={t("common.delete")}
                          className="text-bone/30 hover:text-status-critical cursor-pointer px-1 disabled:cursor-not-allowed"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setShowAddSource((v) => !v)}
                  className="border-bone/12 text-bone/40 hover:border-gold hover:text-gold-deep flex min-h-8 cursor-pointer items-center border px-2.5 text-[11px] transition-colors"
                >
                  {t("reports.addSourceButton")}
                </button>
              </div>

              {showAddSource && (
                <div className="border-bone/10 flex flex-wrap items-center gap-1.5 border p-2">
                  <input
                    value={newSourceName}
                    onChange={(e) => setNewSourceName(e.target.value)}
                    placeholder={t("reports.newSourceName")}
                    className="border-bone/12 bg-white text-bone focus:border-gold min-h-8 flex-1 border px-2 text-xs outline-none"
                  />
                  <input
                    value={newSourceUrl}
                    onChange={(e) => setNewSourceUrl(e.target.value)}
                    placeholder={t("reports.urlPlaceholder")}
                    dir="ltr"
                    className="border-bone/12 bg-white text-bone focus:border-gold min-h-8 flex-[2] border px-2 text-start text-xs outline-none"
                  />
                  <select
                    value={newSourceRegion}
                    onChange={(e) =>
                      setNewSourceRegion(e.target.value as Region)
                    }
                    className="border-bone/12 bg-white text-bone focus:border-gold min-h-8 cursor-pointer border px-2 text-xs outline-none"
                  >
                    {REGIONS.map((region) => (
                      <option key={region} value={region}>
                        {t(`reports.regions.${region}`)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddSource}
                    disabled={
                      isManagingSources || !newSourceName || !newSourceUrl
                    }
                    className="bg-gold text-ink hover:bg-gold-bright min-h-8 cursor-pointer px-3 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {t("reports.addSourceButton")}
                  </button>
                </div>
              )}
            </div>

            {/* ---- fetch today's headlines ------------------------------- */}
            <div className="border-bone/10 space-y-3 border p-3">
              {/* Keyword fetching: only the news that matches these words. */}
              <div className="space-y-3">
                <p className="text-bone text-xs font-semibold">{t("reports.keywords.title")}</p>
                <p className="text-bone/55 text-[11px] leading-relaxed">{t("reports.keywords.help")}</p>
                <KeywordInput
                  label={t("reports.keywords.include")}
                  placeholder={t("reports.keywords.includePlaceholder")}
                  values={includeKeywords}
                  onChange={setIncludeKeywords}
                  removeLabel={t("common.remove")}
                />
                <KeywordInput
                  label={t("reports.keywords.exclude")}
                  placeholder={t("reports.keywords.excludePlaceholder")}
                  values={excludeKeywords}
                  onChange={setExcludeKeywords}
                  tone="exclude"
                  removeLabel={t("common.remove")}
                />
                <label className="flex cursor-pointer items-start gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={searchArticles}
                    onChange={(e) => setSearchArticles(e.target.checked)}
                    className="mt-0.5 min-h-4 min-w-4 cursor-pointer"
                  />
                  <span>
                    <span className="text-bone/85">{t("reports.keywords.searchArticles")}</span>
                    <span className="text-bone/50 block text-[11px]">{t("reports.keywords.searchArticlesHint")}</span>
                  </span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleKeywordFetch}
                    disabled={isFetchingHeadlines || selectedSourceUrls.size === 0}
                    className="bg-gold text-ink hover:bg-gold-bright cursor-pointer px-4 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isFetchingHeadlines ? t("reports.fetchingHeadlines") : t("reports.keywords.fetch")}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveWatchlist}
                    disabled={isSavingWatchlist}
                    className="border-bone/26 text-bone/70 hover:border-gold hover:text-gold-deep cursor-pointer border px-4 py-2 text-xs transition-colors disabled:opacity-40"
                  >
                    {isSavingWatchlist ? t("common.saving") : t("reports.keywords.save")}
                  </button>
                  {watchlistSaved && (
                    <span role="status" className="text-status-clear text-xs">
                      {t("reports.keywords.saved")}
                    </span>
                  )}
                </div>
                {keywordStats && headlineGroups && (
                  <p role="status" className="text-bone/60 text-[11px]">
                    {t("reports.keywords.stats", {
                      matched: headlineGroups.reduce((sum, group) => sum + group.headlines.length, 0),
                      scanned: keywordStats.scanned,
                    })}
                    {keywordStats.articlesSearched > 0 &&
                      ` · ${t("reports.keywords.articlesSearched", { count: keywordStats.articlesSearched })}`}
                    {keywordStats.articleCapReached && ` · ${t("reports.keywords.capReached")}`}
                  </p>
                )}
              </div>

              <div className="border-bone/10 flex flex-wrap items-center gap-2 border-t pt-3">
                <button
                  type="button"
                  onClick={handleFetchHeadlines}
                  disabled={isFetchingHeadlines || selectedSourceUrls.size === 0}
                  className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink cursor-pointer border px-4 py-2 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isFetchingHeadlines
                    ? t("reports.fetchingHeadlines")
                    : t("reports.keywords.fetchAll")}
                </button>
                {headlineGroups && (
                  <button
                    type="button"
                    onClick={() => {
                      setHeadlineGroups(null);
                      setCheckedHeadlines(new Map());
                    }}
                    className="text-bone/40 hover:text-gold-deep ms-auto cursor-pointer text-xs transition-colors"
                  >
                    {t("common.hide")}
                  </button>
                )}
              </div>

              {headlineGroups && (
                <HeadlineBrowser
                  groups={headlineGroups}
                  checked={checkedHeadlines}
                  onToggle={toggleHeadline}
                  onUseOne={handleUseOneHeadline}
                  onUseSelected={handleUseSelectedHeadlines}
                  pullingUrl={pullingUrl}
                  isPulling={isPullingHeadlines}
                />
              )}
            </div>

            {sources.map((row, i) => (
              <div
                key={row.key}
                className="border-bone/14 space-y-2 border p-3"
              >
                <div className="flex items-center gap-2">
                  <span className="text-bone/56 text-xs tabular-nums">
                    {i + 1}
                  </span>
                  <select
                    value={row.region}
                    onChange={(e) =>
                      updateSource(row.key, {
                        region: e.target.value as Region,
                      })
                    }
                    className="border-bone/16 bg-white text-bone focus:border-gold min-h-11 cursor-pointer border px-2 text-xs outline-none"
                  >
                    {REGIONS.map((region) => (
                      <option key={region} value={region}>
                        {t(`reports.regions.${region}`)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setSources((rows) =>
                        rows.filter((r) => r.key !== row.key),
                      )
                    }
                    disabled={sources.length === 1}
                    className="text-bone/56 hover:text-status-critical ms-auto flex min-h-11 cursor-pointer items-center text-xs transition-colors disabled:pointer-events-none disabled:opacity-30"
                  >
                    {t("common.remove")}
                  </button>
                </div>

                {/* A URL is Latin and stays LTR whatever the console's language. */}
                <input
                  value={row.url}
                  dir="ltr"
                  onChange={(e) =>
                    updateSource(row.key, { url: e.target.value })
                  }
                  placeholder={t("reports.urlPlaceholder")}
                  autoComplete="off"
                  className="border-bone/16 bg-white text-bone focus:border-gold w-full border px-3 py-2 text-start text-sm outline-none transition-colors"
                />
                <textarea
                  value={row.notes}
                  onChange={(e) =>
                    updateSource(row.key, { notes: e.target.value })
                  }
                  placeholder={t("reports.notesPlaceholder")}
                  rows={2}
                  className="border-bone/16 bg-white text-bone focus:border-gold w-full resize-y border px-3 py-2 text-sm outline-none transition-colors"
                />
              </div>
            ))}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSources((rows) => [...rows, newRow()])}
                className="border-bone/26 text-bone/70 hover:border-gold hover:text-gold-deep cursor-pointer border px-4 py-2 text-xs transition-colors"
              >
                {t("reports.addSource")}
              </button>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={isPending || !canGenerate}
                className="bg-gold text-ink hover:bg-gold-bright ms-auto cursor-pointer px-5 py-2 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isPending && !draftItems
                  ? t("reports.generating")
                  : t("reports.generate")}
              </button>
            </div>
          </div>
        </Panel>

        {/* ---- draft review ------------------------------------------------ */}
        <Panel label={t("reports.review")}>
          <div id="report-review" className="scroll-mt-24 space-y-4 p-5">
            {draftItems && editingDate && (
              <p className="border-gold/50 text-gold-deep rounded-md border bg-[#fbf6e6] px-3 py-2 text-xs">
                {t("reports.editingNotice", {
                  date: formatDate(new Date(`${editingDate}T00:00:00Z`), locale, {
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                    timeZone: "UTC",
                  }),
                })}
              </p>
            )}
            {!draftItems && (
              <div className="space-y-3">
                <p className="text-bone/50 text-sm">
                  {t("reports.reviewEmpty")}
                </p>
                <button
                  type="button"
                  onClick={handleAddManualItem}
                  className="border-bone/26 text-bone/70 hover:border-gold hover:text-gold-deep cursor-pointer border px-4 py-2 text-xs transition-colors"
                >
                  {t("reports.addManualItem")}
                </button>
              </div>
            )}

            {draftItems && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t("reports.date")}>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="border-bone/16 bg-white text-bone focus:border-gold w-full border px-3 py-2 text-sm outline-none transition-colors"
                    />
                  </Field>
                  <Field label={t("reports.weather")}>
                    <input
                      value={weather}
                      onChange={(e) => setWeather(e.target.value)}
                      placeholder={t("reports.weatherPlaceholder")}
                      className="border-bone/16 bg-white text-bone focus:border-gold w-full border px-3 py-2 text-sm outline-none transition-colors"
                    />
                  </Field>
                  <Field label={t("reports.kurdistanThreat")}>
                    <select
                      value={kurdistanThreat}
                      onChange={(e) =>
                        setKurdistanThreat(e.target.value as ThreatLevel)
                      }
                      className="border-bone/16 bg-white text-bone focus:border-gold w-full cursor-pointer border px-3 py-2 text-xs outline-none"
                    >
                      {THREAT_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {t(`reports.threat.${level}`)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t("reports.iraqThreat")}>
                    <select
                      value={iraqThreat}
                      onChange={(e) =>
                        setIraqThreat(e.target.value as ThreatLevel)
                      }
                      className="border-bone/16 bg-white text-bone focus:border-gold w-full cursor-pointer border px-3 py-2 text-xs outline-none"
                    >
                      {THREAT_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {t(`reports.threat.${level}`)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t("reports.politicalKurdistan")}>
                    <input
                      value={politicalKurdistan}
                      onChange={(e) => setPoliticalKurdistan(e.target.value)}
                      className="border-bone/16 bg-white text-bone focus:border-gold w-full border px-3 py-2 text-sm outline-none transition-colors"
                    />
                  </Field>
                  <Field label={t("reports.politicalIraq")}>
                    <input
                      value={politicalIraq}
                      onChange={(e) => setPoliticalIraq(e.target.value)}
                      className="border-bone/16 bg-white text-bone focus:border-gold w-full border px-3 py-2 text-sm outline-none transition-colors"
                    />
                  </Field>
                </div>

                <Field label={t("reports.executiveSummary")}>
                  <textarea
                    value={executiveSummary}
                    onChange={(e) => setExecutiveSummary(e.target.value)}
                    placeholder={t("reports.executiveSummaryPlaceholder")}
                    rows={4}
                    className="border-bone/16 bg-white text-bone focus:border-gold w-full resize-y border px-3 py-2 text-sm outline-none transition-colors"
                  />
                  <p className="text-bone/45 mt-1.5 text-xs">
                    {t("reports.executiveSummaryHint")}
                  </p>
                </Field>

                {/*
                 * Collapsed by default, same reasoning as the intelligence
                 * console's "Incident details": every field here is optional
                 * and most of the console's other work does not touch it, so
                 * it should not push the items an analyst edits every day
                 * further down the page.
                 */}
                <details className="border-bone/12 border-t pt-4">
                  <summary className="text-bone/55 hover:text-bone cursor-pointer text-xs select-none">
                    {t("reports.governorateMatrix")}
                  </summary>

                  <div className="mt-4 space-y-5">
                    {REGION_GROUPS.map((group) => (
                      <div key={group} className="space-y-2">
                        <h4 className="text-gold-deep/78 text-xs font-medium tracking-wide uppercase">
                          {t(`reports.regionGroups.${group}`)}
                        </h4>
                        <div className="space-y-2">
                          {GOVERNORATES.filter((g) => g.group === group).map(
                            ({ key }) => {
                              const row = governorateMatrix[key];
                              return (
                                <div
                                  key={key}
                                  className="border-bone/12 space-y-2 border p-2.5"
                                >
                                  <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
                                    <span className="text-bone/78 text-sm">
                                      {t(`reports.governorateNames.${key}`)}
                                    </span>
                                    <select
                                      value={row.risk}
                                      onChange={(e) =>
                                        updateGovernorate(key, {
                                          risk: e.target.value as ThreatLevel,
                                        })
                                      }
                                      className="border-bone/16 bg-white text-bone focus:border-gold min-h-9 cursor-pointer border px-2 text-xs outline-none"
                                    >
                                      {THREAT_LEVELS.map((level) => (
                                        <option key={level} value={level}>
                                          {t(`reports.threat.${level}`)}
                                        </option>
                                      ))}
                                    </select>
                                    <select
                                      value={row.trend}
                                      onChange={(e) =>
                                        updateGovernorate(key, {
                                          trend: e.target.value as RiskTrend,
                                        })
                                      }
                                      className="border-bone/16 bg-white text-bone focus:border-gold min-h-9 cursor-pointer border px-2 text-xs outline-none"
                                    >
                                      {RISK_TRENDS.map((trend) => (
                                        <option key={trend} value={trend}>
                                          {t(`reports.trend.${trend}`)}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <input
                                    value={row.driver}
                                    onChange={(e) =>
                                      updateGovernorate(key, {
                                        driver: e.target.value,
                                      })
                                    }
                                    placeholder={t(
                                      "reports.governorateDriverPlaceholder",
                                    )}
                                    className="border-bone/16 bg-white text-bone focus:border-gold w-full border px-2.5 py-1.5 text-xs outline-none transition-colors"
                                  />
                                </div>
                              );
                            },
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>

                <div className="border-bone/12 space-y-3 border-t pt-4">
                  {draftItems.map((item, i) => (
                    <div
                      key={i}
                      className="border-bone/14 space-y-2 border p-3"
                    >
                      <div className="flex items-center gap-2">
                        {/* `min-h-11` rather than `py-1`: this is an
                            interactive control, so it carries the same 44px
                            touch target as every other one in the console. */}
                        <select
                          value={item.region}
                          onChange={(e) =>
                            updateDraftItem(i, {
                              region: e.target.value as Region,
                            })
                          }
                          className="border-bone/16 bg-white text-gold-deep/78 focus:border-gold min-h-11 cursor-pointer border px-2 text-xs outline-none"
                        >
                          {REGIONS.map((region) => (
                            <option key={region} value={region}>
                              {t(`reports.regions.${region}`)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftItems((items) =>
                              items
                                ? items.filter((_, idx) => idx !== i)
                                : items,
                            )
                          }
                          className="text-bone/56 hover:text-status-critical ms-auto flex min-h-11 cursor-pointer items-center text-xs transition-colors"
                        >
                          {t("common.remove")}
                        </button>
                      </div>
                      <input
                        value={item.title}
                        onChange={(e) =>
                          updateDraftItem(i, { title: e.target.value })
                        }
                        className="border-bone/16 bg-white text-bone focus:border-gold w-full border px-3 py-2 text-sm font-semibold outline-none transition-colors"
                      />
                      <textarea
                        value={item.body}
                        onChange={(e) =>
                          updateDraftItem(i, { body: e.target.value })
                        }
                        rows={4}
                        className="border-bone/16 bg-white text-bone focus:border-gold w-full resize-y border px-3 py-2 text-sm leading-relaxed outline-none transition-colors"
                      />
                      {item.url && (
                        <p dir="ltr" className="text-bone/56 truncate text-start text-xs">
                          {item.url}
                        </p>
                      )}
                      <EventEditor
                        item={item}
                        onChange={(patch) => updateDraftItem(i, patch)}
                      />
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleAddManualItem}
                  className="border-bone/26 text-bone/70 hover:border-gold hover:text-gold-deep cursor-pointer border px-4 py-2 text-xs transition-colors"
                >
                  {t("reports.addManualItem")}
                </button>

                <div className="border-bone/16 flex gap-2 border-t pt-4">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={isPending || !canGenerate}
                    className="bg-gold text-ink hover:bg-gold-bright cursor-pointer px-5 py-2 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isPending
                      ? t("common.saving")
                      : t("reports.saveReport")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftItems(null);
                      setEditingDate(null);
                    }}
                    className="border-bone/26 text-bone/70 hover:border-gold hover:text-gold-deep cursor-pointer border px-4 py-2 text-xs transition-colors"
                  >
                    {t("reports.discard")}
                  </button>
                </div>
              </>
            )}
          </div>
        </Panel>
      </div>

      {/* ---- recipients ----------------------------------------------------- */}
      <Panel label={t("reports.recipients")}>
        <div className="text-bone/55 flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-sm leading-relaxed">
          <p className="min-w-0 flex-1">{t("reports.recipientsIntro")}</p>
          <Link
            href="/admin/emailing"
            className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink flex min-h-11 shrink-0 items-center border px-3 text-xs transition-colors"
          >
            {t("reports.recipientsOpen")}
          </Link>
        </div>
      </Panel>

      {/* ---- history ------------------------------------------------------ */}
      <Panel label={t("reports.history")}>
        {reports.length > 0 && (
          <div className="border-bone/10 border-b p-4">
            <NewsFilters
              value={historyFilters}
              onChange={setHistoryFilters}
              pins={historyPins(historyFilters, reports)}
              summary={v("newsFilters.reports", { count: shownReports.length })}
              wide
            />
            {clients.length > 0 && (
              <label className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-bone/60">{t("reports.clients.logoOnPdf")}</span>
                <select
                  value={pdfClient}
                  onChange={(e) => setPdfClient(e.target.value)}
                  className="border-bone/16 text-bone focus:border-gold min-h-9 cursor-pointer rounded-md border bg-white px-2 text-xs outline-none"
                >
                  <option value="">{t("reports.clients.noClientLogo")}</option>
                  {clients
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <ReportExport clientId={pdfClient} />
          </div>
        )}
        <ul className="divide-bone/6 divide-y">
          {reports.length === 0 && (
            <li className="text-bone/50 px-4 py-6 text-sm">
              {t("reports.historyEmpty")}
            </li>
          )}
          {reports.length > 0 && shownReports.length === 0 && (
            <li className="text-bone/50 px-4 py-6 text-sm">{v("newsFilters.noReports")}</li>
          )}
          {shownReports.map(({ report, items: matched }) => (
            <li
              key={report.id}
              className="flex flex-wrap items-center gap-3 px-4 py-3"
            >
              <span className="text-bone/85 flex-1 text-sm">
                {formatDate(new Date(report.date), locale, {
                  weekday: "long",
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}
              </span>
              <span className="text-bone/50 text-xs">
                {t("reports.itemCount", {
                  count: report.content.items.length,
                })}
              </span>
              <span className="text-bone/56 text-xs">
                {t("reports.threatSummary", {
                  kurdistan: t(`reports.threat.${report.kurdistanThreat}`),
                  iraq: t(`reports.threat.${report.iraqThreat}`),
                })}
              </span>
              {report.createdByName && (
                <span className="text-bone/56 hidden text-xs sm:inline">
                  {report.createdByName}
                </span>
              )}
              <div className="w-full">
                <ReportTags items={matched} />
              </div>
              <button
                type="button"
                onClick={() => setHistoryMapId(historyMapId === report.id ? null : report.id)}
                aria-expanded={historyMapId === report.id}
                className="border-bone/20 text-bone/70 hover:border-gold hover:text-gold-deep flex min-h-11 cursor-pointer items-center border px-3 text-xs transition-colors"
              >
                {historyMapId === report.id ? v("newsFilters.hideMap") : v("newsFilters.onMap")}
              </button>
              <button
                type="button"
                onClick={() => handleEdit(report)}
                disabled={isPending}
                className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink flex min-h-11 cursor-pointer items-center border px-3 text-xs transition-colors disabled:opacity-40"
              >
                {t("reports.editReport")}
              </button>
              <a
                href={`/api/admin/reports/${report.id}/pdf${clientQuery ? `?${clientQuery}` : ""}`}
                className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink flex min-h-11 cursor-pointer items-center border px-3 text-xs transition-colors"
              >
                {t("reports.downloadWithSources")}
              </a>
              <a
                href={`/api/admin/reports/${report.id}/pdf?sources=0${clientQuery ? `&${clientQuery}` : ""}`}
                className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink flex min-h-11 cursor-pointer items-center border px-3 text-xs transition-colors"
              >
                {t("reports.downloadWithoutSources")}
              </a>
              <a
                href={`/api/admin/reports/${report.id}/pdf?style=short${clientQuery ? `&${clientQuery}` : ""}`}
                className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink flex min-h-11 cursor-pointer items-center border px-3 text-xs transition-colors"
              >
                {t("reports.shortSummariesPdf")}
              </a>
              <button
                type="button"
                onClick={() =>
                  setEmailOpenId(emailOpenId === report.id ? null : report.id)
                }
                aria-expanded={emailOpenId === report.id}
                className="border-bone/20 text-bone/70 hover:border-gold hover:text-gold-deep flex min-h-11 cursor-pointer items-center border px-3 text-xs transition-colors"
              >
                {t("reports.emailReport")}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(report.id)}
                disabled={isPending}
                className="border-status-critical/40 text-status-critical hover:bg-status-critical hover:text-ink flex min-h-11 cursor-pointer items-center border px-3 text-xs transition-colors disabled:opacity-40"
              >
                {t("common.delete")}
              </button>

              {historyMapId === report.id && (
                <div className="w-full">
                  <ReportEventMap items={matched} compact />
                </div>
              )}
              {emailOpenId === report.id && (
                <div className="w-full">
                  <EmailReportForm
                    reportId={report.id}
                    onSent={() => setEmailOpenId(null)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

const initialEmailState: SendReportEmailState = { status: "idle" };

/**
 * The compose row for emailing one saved report to a client, as the same
 * branded PDF "Download PDF" produces. Its own component, not inlined in
 * the list's `.map()`, because `useActionState` needs one call per report
 * row rather than one shared between all of them.
 */
function EmailReportForm({
  reportId,
  onSent,
}: {
  reportId: string;
  /** Collapses the row back once a send actually succeeds. */
  onSent: () => void;
}) {
  const t = useTranslations("admin");
  const [state, formAction] = useActionState(sendReportEmail, initialEmailState);

  // Collapses the row a beat after a successful send, so the confirmation
  // message is actually readable before the form disappears. Effect, not a
  // call during render, so it fires once per success rather than on every
  // re-render while `state.status` stays "success".
  useEffect(() => {
    if (state.status !== "success") return;
    const timer = setTimeout(onSent, 1400);
    return () => clearTimeout(timer);
  }, [state.status, onSent]);

  return (
    <form
      action={formAction}
      className="border-bone/12 bg-surface mt-1 flex flex-wrap items-start gap-2 border p-3"
    >
      <input type="hidden" name="id" value={reportId} />
      <input
        type="email"
        name="email"
        dir="ltr"
        required
        defaultValue={state.email}
        placeholder={t("reports.emailPlaceholder")}
        aria-label={t("reports.emailPlaceholder")}
        className="border-bone/16 bg-white text-bone focus:border-gold min-w-0 flex-1 border px-3 py-2 text-start text-xs outline-none transition-colors"
      />
      <input
        type="text"
        name="note"
        defaultValue={state.note}
        placeholder={t("reports.emailNotePlaceholder")}
        aria-label={t("reports.emailNotePlaceholder")}
        className="border-bone/16 bg-white text-bone focus:border-gold min-w-0 flex-2 border px-3 py-2 text-start text-xs outline-none transition-colors"
      />
      <select
        name="sources"
        defaultValue="1"
        aria-label={t("reports.emailVersion")}
        className="border-bone/16 bg-white text-bone focus:border-gold min-h-11 cursor-pointer border px-2 text-xs outline-none"
      >
        <option value="1">{t("reports.versionWithSources")}</option>
        <option value="0">{t("reports.versionWithoutSources")}</option>
      </select>
      <EmailSendButton />

      {state.status !== "idle" && state.messageKey && (
        <p
          role="status"
          className={`w-full text-xs leading-relaxed ${
            state.status === "error" ? "text-status-critical" : "text-status-clear"
          }`}
        >
          {t(`reports.${state.messageKey}`, { email: state.email ?? "" })}
        </p>
      )}
    </form>
  );
}

/** Disabled and relabelled while the PDF renders and the mail sends — both
 * take longer than a form submit usually does. */
function EmailSendButton() {
  const t = useTranslations("admin.reports");
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="bg-gold text-ink hover:bg-gold-bright flex min-h-11 shrink-0 cursor-pointer items-center px-4 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
    >
      {pending ? t("emailSending") : t("emailSend")}
    </button>
  );
}

/**
 * A keyword list as removable chips plus a box to add more. Enter or a comma
 * adds what is typed; pasting a list separated by commas or new lines adds
 * them all at once.
 */
function KeywordInput({
  label,
  placeholder,
  values,
  onChange,
  tone = "include",
  removeLabel,
}: {
  label: string;
  placeholder: string;
  values: string[];
  onChange: (next: string[]) => void;
  tone?: "include" | "exclude";
  removeLabel: string;
}) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const parts = raw.split(/[,\n،]+/).map((part) => part.trim()).filter(Boolean);
    if (parts.length === 0) return;
    const seen = new Set(values.map((value) => value.toLowerCase()));
    onChange([...values, ...parts.filter((part) => !seen.has(part.toLowerCase()))]);
    setDraft("");
  };
  const chip =
    tone === "exclude"
      ? "border-status-critical/40 text-status-critical"
      : "border-gold/50 text-gold-deep";

  return (
    <div>
      <span className="text-bone/60 mb-1 block text-[11px]">{label}</span>
      <div className="border-bone/16 focus-within:border-gold flex min-h-11 flex-wrap items-center gap-1.5 border bg-white px-2 py-1.5">
        {values.map((value) => (
          <span key={value} className={`flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-xs ${chip}`}>
            {value}
            <button
              type="button"
              onClick={() => onChange(values.filter((v) => v !== value))}
              aria-label={`${removeLabel}: ${value}`}
              className="cursor-pointer opacity-60 hover:opacity-100"
            >
              ×
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && values.length > 0) {
              onChange(values.slice(0, -1));
            }
          }}
          onBlur={() => add(draft)}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (/[,\n،]/.test(text)) {
              e.preventDefault();
              add(text);
            }
          }}
          placeholder={values.length === 0 ? placeholder : ""}
          className="text-bone min-w-[8rem] flex-1 bg-transparent py-1 text-xs outline-none"
        />
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="text-bone/55 mb-1.5 block text-xs">
        {label}
      </span>
      {children}
    </label>
  );
}
