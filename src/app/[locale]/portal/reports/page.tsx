import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requirePortalUser } from "@/lib/portal/entitlement";
import { getEventsEnding, getLatestBrief, getRecentBriefs } from "@/lib/portal/reports";
import ReportsStation from "@/components/portal/ReportsStation";
import HistoryBrowser from "@/components/news/HistoryBrowser";
import { loadHistoryIndex } from "@/lib/history-index";
import { portalReportClientId } from "@/lib/portal/report-client";
import { prisma } from "@/lib/prisma";
import { resolveReportSettings } from "@/lib/report-settings";

/** How far back the Daily Brief's trend chart looks: this week and last. */
const TREND_DAYS = 14;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "portal.reports" });
  return { title: t("title") };
}

/** How many reports the Briefing Logs and Reports archive load — a year. */
const BRIEFING_LOG_DEPTH = 365;

export default async function PortalReportsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requirePortalUser(locale);

  const [latestBrief, recentBriefs] = await Promise.all([
    getLatestBrief(),
    getRecentBriefs(BRIEFING_LOG_DEPTH),
  ]);
  // The two weeks ending on the latest brief's day — not "today", so a brief
  // filed yesterday still shows a full this-week/last-week comparison.
  const trendEvents = latestBrief
    ? await getEventsEnding(new Date(latestBrief.date), TREND_DAYS)
    : [];

  // History and export, the same as the admin's (client design, 28 Nov 2026):
  // every Daily report, and the Short Summaries made for no client or for the
  // viewer's own client, whose logo their exports carry.
  const ownClientId = await portalReportClientId(user.email);
  const [historyEntries, ownClient, settingsRow] = await Promise.all([
    loadHistoryIndex({ portal: true, clientId: ownClientId }).catch(() => []),
    ownClientId ? prisma.reportClient.findUnique({ where: { id: ownClientId }, select: { name: true } }).catch(() => null) : null,
    prisma.reportSettings.findUnique({ where: { id: "default" }, select: { data: true } }).catch(() => null),
  ]);
  const t = await getTranslations({ locale, namespace: "reportVocab.history" });

  return (
    <>
      <ReportsStation
        name={user.name ?? user.email}
        latestBrief={latestBrief}
        recentBriefs={recentBriefs}
        trendEvents={trendEvents}
      />
      <section className="mt-10 pb-12">
        <h2 className="text-bone mb-3 text-lg font-semibold">{t("title")}</h2>
        <HistoryBrowser
          mode="portal"
          entries={historyEntries}
          ownClientName={ownClient?.name ?? null}
          sourceLinks={resolveReportSettings(settingsRow?.data).sourceLinks}
        />
      </section>
    </>
  );
}
