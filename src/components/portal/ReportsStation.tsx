"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  type ConsoleReport,
  type ReportNewsItem,
} from "@/lib/report-shape";
import { categoryColor, joinPlace } from "@/lib/pdf/report-labels";
import { orderReportEvents } from "@/lib/report-order";
import { placesOf } from "@/lib/report-geo";
import ReportEventMap from "@/components/portal/ReportEventMap";
import { NO_NEWS_FILTERS, NewsFilters, filtersActive, type NewsFilterState } from "@/components/news/NewsFilters";
import { ReportTags, historyPins, matchingItems } from "@/components/news/ReportHistory";
import Reveal from "@/components/Reveal";
import {
  ByGovernorate,
  EventTypes,
  SeverityCounters,
  ThreatIntensity,
  TopIncidents,
  TrendVelocity,
} from "@/components/portal/BriefAnalytics";
import type { DatedEvent } from "@/lib/portal/reports";
import { formatDate } from "@/lib/portal/format";
import { cn } from "@/lib/utils";

type Tab = "brief" | "logs" | "reports";

const threatTone: Record<
  ConsoleReport["iraqThreat"],
  { color: string; opacity: string }
> = {
  LOW: { color: "var(--color-status-clear)", opacity: "1" },
  MODERATE: { color: "var(--color-status-clear)", opacity: "0.7" },
  HIGH: { color: "var(--color-status-elevated)", opacity: "1" },
  CRITICAL: { color: "var(--color-status-critical)", opacity: "1" },
};

/**
 * The portal's Reports station: today's Daily Brief, the chronological
 * Briefing Log, and the full Reports table with PDF downloads — the same
 * three tabs Conterra's own "Reports" screen carries, all reading from the
 * one list of saved Daily Security Reports the console already files.
 */
export default function ReportsStation({
  name,
  latestBrief,
  recentBriefs,
  trendEvents,
}: {
  name: string;
  latestBrief: ConsoleReport | null;
  recentBriefs: ConsoleReport[];
  /** Report events from the 14 days ending on the latest brief's day. */
  trendEvents: DatedEvent[];
}) {
  const t = useTranslations("portal.reports");
  const [tab, setTab] = useState<Tab>("brief");
  const v = useTranslations("reportVocab");
  const [filters, setFilters] = useState<NewsFilterState>(NO_NEWS_FILTERS);
  // A report shows when any of its stories passes every filter; its row then
  // carries the tags (and map) of those stories.
  const filteredBriefs = useMemo<ArchiveRow[]>(
    () =>
      recentBriefs
        .map((report) => ({ report, items: matchingItems(filters, report) }))
        .filter((row) => row.items.length > 0 || !filtersActive(filters)),
    [recentBriefs, filters],
  );

  const tabs: { id: Tab; label: string }[] = [
    { id: "brief", label: t("tabBrief") },
    { id: "logs", label: t("tabLogs") },
    { id: "reports", label: t("tabReports") },
  ];

  return (
    <div>
      <header className="mb-6">
        <h1 className="font-display text-bone text-3xl font-light">
          {t("title")}
        </h1>
        <p className="text-bone/55 mt-2 max-w-2xl text-sm leading-relaxed">
          {t("intro")}
        </p>
      </header>

      <div role="tablist" aria-label={t("title")} className="mb-6 flex flex-wrap gap-2">
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "flex min-h-11 cursor-pointer items-center rounded-full border px-5 text-sm transition-colors",
              tab === id
                ? "border-gold/60 bg-gold/12 text-gold-deep"
                : "border-bone/16 text-bone/70 hover:border-bone/35 hover:text-bone",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "brief" &&
        (latestBrief ? (
          <div className="space-y-6">
            {/* Conterra's brief layout: the write-up beside a column holding
                the day's event map and its severity counts, the analytics
                underneath. */}
            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_23rem]">
              <DailyBrief report={latestBrief} name={name} />
              <aside className="space-y-4 xl:sticky xl:top-6" aria-label={t("mapLabel")}>
                <ReportEventMap items={latestBrief.content.items} compact />
                <SeverityCounters items={latestBrief.content.items} />
              </aside>
            </div>
            {/* Each block fades up as it scrolls in, as on the public site. */}
            <Reveal>
              <TrendVelocity events={trendEvents} endDate={latestBrief.date} />
            </Reveal>
            <Reveal>
              <TopIncidents items={latestBrief.content.items} />
            </Reveal>
            <div className="grid gap-6 lg:grid-cols-3">
              <Reveal>
                <ByGovernorate items={latestBrief.content.items} />
              </Reveal>
              <Reveal delay={0.08}>
                <ThreatIntensity items={latestBrief.content.items} />
              </Reveal>
              <Reveal delay={0.16}>
                <EventTypes items={latestBrief.content.items} />
              </Reveal>
            </div>
          </div>
        ) : (
          <EmptyState message={t("noBriefYet")} />
        ))}

      {tab !== "brief" && (
        <section className="border-bone/14 bg-surface/40 mb-6 rounded-2xl border p-4">
          <NewsFilters
            value={filters}
            onChange={setFilters}
            pins={historyPins(filters, recentBriefs)}
            summary={v("newsFilters.reports", { count: filteredBriefs.length })}
            wide
          />
        </section>
      )}

      {tab === "logs" && <BriefingLogs reports={filteredBriefs} />}

      {tab === "reports" && <ReportsTable reports={filteredBriefs} />}
    </div>
  );
}

/** "Good morning" / afternoon / evening, resolved from the visitor's own
 * clock after mount — never on the server, which knows only its own time
 * zone and would greet a Duhok client with a Virginia data centre's hour. */
function useGreeting() {
  const t = useTranslations("portal.reports");
  const [period, setPeriod] = useState<"morning" | "afternoon" | "evening" | null>(
    null,
  );

  useEffect(() => {
    // Deferred so the initial detection never sets state synchronously
    // within the effect body itself — the same pattern the hero's own
    // pointer-fine detection uses, for the same reason.
    queueMicrotask(() => {
      const hour = new Date().getHours();
      setPeriod(hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening");
    });
  }, []);

  // Neutral on the server and for the first client render, so hydration
  // never has to reconcile two different greetings.
  return period ? t(`greeting.${period}`) : t("greeting.neutral");
}

function DailyBrief({
  report,
  name,
  compact = false,
}: {
  report: ConsoleReport;
  name: string;
  /** Used inline under Briefing Logs, where a report is one entry among many
   * rather than "today" — no greeting, no share/download chrome, just the
   * summary and the incidents. */
  compact?: boolean;
}) {
  const t = useTranslations("portal.reports");
  const locale = useLocale();
  const greeting = useGreeting();

  const summary =
    report.executiveSummary?.trim() ||
    t("summaryFallback", { count: report.content.items.length });

  async function handleShare() {
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title: t("title"), url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url).catch(() => {});
  }

  return (
    <article
      className={
        compact
          ? ""
          : "border-bone/14 bg-surface/20 rounded-3xl border p-6 sm:p-8"
      }
    >
      {!compact && (
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="border-gold/35 bg-gold/10 text-gold-deep flex size-11 shrink-0 items-center justify-center rounded-full border">
              <svg viewBox="0 0 20 20" className="size-5" fill="none" aria-hidden>
                <path d="m2.5 4.5 7.5 5.5 7.5-5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                <rect x="2.5" y="4.5" width="15" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </span>
            <div>
              <h2 className="font-display text-bone text-xl">
                {greeting}, {name}
              </h2>
              <p className="text-bone/55 mt-1 text-sm">
                {t("subtitle", {
                  date: formatDate(new Date(report.date), locale, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  }),
                })}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={handleShare}
              aria-label={t("share")}
              title={t("share")}
              className="border-bone/20 text-bone/70 hover:border-gold hover:text-gold-deep flex size-10 cursor-pointer items-center justify-center rounded-full border transition-colors"
            >
              <svg viewBox="0 0 20 20" className="size-4" fill="none" aria-hidden>
                <circle cx="15" cy="5" r="2" stroke="currentColor" strokeWidth="1.4" />
                <circle cx="5" cy="10" r="2" stroke="currentColor" strokeWidth="1.4" />
                <circle cx="15" cy="15" r="2" stroke="currentColor" strokeWidth="1.4" />
                <path d="m6.7 9 6.6-3.1M6.7 11l6.6 3.1" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </button>
            <PdfLinks reportId={report.id} />
          </div>
        </div>
      )}

      {!compact && (
        <p className="text-gold-deep/70 mt-5 text-xs tracking-[0.14em] uppercase">
          {t("snapshotGenerated", {
            date: formatDate(new Date(report.updatedAt), locale, {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            }),
          })}
        </p>
      )}

      <h3 className={cn("text-gold-deep/85 text-xs font-medium tracking-[0.16em] uppercase", compact ? "" : "mt-6")}>
        {t("executiveSummary")}
      </h3>
      <p className="text-bone/80 mt-2 text-sm leading-relaxed text-pretty">
        {summary}
      </p>

      <ReportBody items={report.content.items} />
    </article>
  );
}

type ArchiveRow = { report: ConsoleReport; items: ReportNewsItem[] };

function BriefingLogs({ reports }: { reports: ArchiveRow[] }) {
  const t = useTranslations("portal.reports");
  const locale = useLocale();
  const [openId, setOpenId] = useState<string | null>(null);

  if (reports.length === 0) return <EmptyState message={t("noBriefYet")} />;

  return (
    <ul className="border-bone/14 divide-bone/10 divide-y rounded-2xl border">
      {reports.map(({ report, items }) => {
        const open = openId === report.id;
        return (
          <li key={report.id}>
            <button
              type="button"
              onClick={() => setOpenId(open ? null : report.id)}
              aria-expanded={open}
              className="hover:bg-bone/[0.03] flex min-h-14 w-full cursor-pointer items-center gap-4 px-5 py-3 text-start transition-colors"
            >
              <svg
                viewBox="0 0 20 20"
                className={cn("text-gold-deep/70 size-3.5 shrink-0 transition-transform", open && "rotate-90 rtl:-rotate-90")}
                fill="none"
                aria-hidden
              >
                <path d="m7.5 4.5 5.5 5.5-5.5 5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="text-bone min-w-0 flex-1 truncate text-sm">
                {formatDate(new Date(report.date), locale, {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                })}
              </span>
              <ThreatDot level={report.iraqThreat} />
              <span className="text-bone/55 shrink-0 text-xs tabular-nums">
                {t("itemCount", { count: report.content.items.length })}
              </span>
            </button>
            <div className="px-5 pb-3 ps-12">
              <ReportTags items={items} />
            </div>

            {open && (
              <div className="border-bone/10 border-t px-5 py-5">
                <DailyBrief report={report} name="" compact />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ReportsTable({ reports }: { reports: ArchiveRow[] }) {
  const t = useTranslations("portal.reports");
  const v = useTranslations("reportVocab");
  const locale = useLocale();
  const [mapId, setMapId] = useState<string | null>(null);

  if (reports.length === 0) return <EmptyState message={t("noBriefYet")} />;

  return (
    <div className="border-bone/14 overflow-hidden rounded-2xl border">
      <ul className="divide-bone/10 divide-y">
        {reports.map(({ report, items }) => (
          <li key={report.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
            <span className="text-bone min-w-[9rem] flex-1 text-sm">
              {formatDate(new Date(report.date), locale, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </span>
            <span className="flex items-center gap-2 text-xs">
              <ThreatDot level={report.kurdistanThreat} />
              <span className="text-bone/55">{t("kurdistan")}</span>
            </span>
            <span className="flex items-center gap-2 text-xs">
              <ThreatDot level={report.iraqThreat} />
              <span className="text-bone/55">{t("iraq")}</span>
            </span>
            <span className="text-bone/50 shrink-0 text-xs tabular-nums">
              {t("itemCount", { count: report.content.items.length })}
            </span>
            <div className="w-full">
              <ReportTags items={items} />
            </div>
            <PdfLinks reportId={report.id} />
            <button
              type="button"
              onClick={() => setMapId(mapId === report.id ? null : report.id)}
              aria-expanded={mapId === report.id}
              className="border-bone/26 text-bone/75 hover:border-gold hover:text-gold-deep flex min-h-9 shrink-0 cursor-pointer items-center rounded-full border px-4 text-xs transition-colors"
            >
              {mapId === report.id ? v("newsFilters.hideMap") : v("newsFilters.viewOnMap")}
            </button>
            {mapId === report.id && (
              <div className="w-full">
                <ReportEventMap items={items} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The report's two PDF versions: identical content, with and without source links. */
function PdfLinks({ reportId }: { reportId: string }) {
  const v = useTranslations("reportVocab");
  const link =
    "border-gold/40 text-gold-deep hover:bg-gold hover:text-ink flex min-h-9 shrink-0 items-center rounded-full border px-4 text-xs transition-colors";
  return (
    <span className="flex flex-wrap gap-2">
      <a href={`/api/portal/reports/${reportId}/pdf`} className={link}>
        {v("pdfWithSources")}
      </a>
      <a href={`/api/portal/reports/${reportId}/pdf?sources=0`} className={link}>
        {v("pdfWithoutSources")}
      </a>
    </span>
  );
}

/**
 * The report's events as the PDF orders them: the Kurdistan short summaries,
 * then the five sections in turn (Kurdistan first within each), then anything
 * filed before sections existed. Numbers match the event map and the PDF.
 */
function ReportBody({ items }: { items: ReportNewsItem[] }) {
  const v = useTranslations("reportVocab");
  const { sections, numbered } = orderReportEvents(items);
  const kurdistan = numbered.filter(({ item }) => item.region === "KURDISTAN");

  // Every place the story names, in the reader's language: "Ramadi, Anbar / Tarmiyah, Baghdad".
  const place = (item: ReportNewsItem) => {
    const places = placesOf(item);
    if (places.length === 0) return joinPlace([item.area, item.district]);
    return places
      .map((p, i) =>
        joinPlace([p.area, i === 0 ? item.district : null, p.governorate ? v(`governorates.${p.governorate}`) : null]),
      )
      .filter(Boolean)
      .join(" / ");
  };

  return (
    <>
      {kurdistan.length > 0 && (
        <>
          <h3 className="text-gold-deep/85 mt-7 text-xs font-medium tracking-[0.16em] uppercase">
            {v("shortSummaries")}
          </h3>
          <ul className="mt-3 space-y-2">
            {kurdistan.map(({ item, number }) => (
              <li key={number} className="flex gap-3 text-sm leading-relaxed">
                <span aria-hidden className="bg-gold/60 mt-2 size-1.5 shrink-0 rounded-full" />
                <p className="text-bone/75">{item.shortSummary?.trim() || item.title}</p>
              </li>
            ))}
          </ul>
        </>
      )}

      {sections.map(({ category, events }) => (
        <section key={category ?? "general"}>
          <h3 className="mt-7 flex items-center gap-2 text-xs font-medium tracking-[0.16em] uppercase">
            <span
              aria-hidden
              className="inline-block size-2.5 rounded-full"
              style={{ background: categoryColor(category) }}
            />
            <span className="text-gold-deep/85">
              {category ? v(`categories.${category}`) : v("uncategorised")}
            </span>
          </h3>
          <ul className="mt-3 space-y-4">
            {events.map(({ item, number }) => {
              const where = place(item);
              const kind = item.classification ? v(`classifications.${item.classification}`) : "";
              return (
                <li key={number} className="flex gap-3 text-sm leading-relaxed">
                  <span
                    className="mt-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded px-1 text-[11px] font-semibold text-white tabular-nums"
                    style={{ background: categoryColor(item.category) }}
                  >
                    {number}
                  </span>
                  <div className="min-w-0">
                    <p className="text-bone font-medium">{item.title}</p>
                    {(where || kind) && (
                      <p className="text-bone/50 mt-0.5 text-xs">
                        {[where, kind].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    <p className="text-bone/70 mt-1">{item.body}</p>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        dir="ltr"
                        className="text-gold-deep/70 hover:text-gold-deep mt-1 block truncate text-xs"
                      >
                        {item.url}
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

function ThreatDot({ level }: { level: ConsoleReport["iraqThreat"] }) {
  const tone = threatTone[level];
  return (
    <span
      aria-hidden
      className="inline-block size-2 rounded-full"
      style={{ background: tone.color, opacity: tone.opacity }}
    />
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <p className="border-bone/14 text-bone/50 rounded-2xl border border-dashed px-6 py-14 text-center text-sm">
      {message}
    </p>
  );
}
