import { getTranslations, setRequestLocale } from "next-intl/server";
import { listReportLogos } from "@/lib/report-logos";
import { requireReportsAccess } from "@/lib/admin";
import ReportConsole from "@/components/admin/ReportConsole";
import { getRecentReports } from "@/lib/dashboard-reports";
import { listCombinedSources } from "@/lib/report-sources-db";
import { prisma } from "@/lib/prisma";
import ReportClientsPanel from "@/components/admin/ReportClientsPanel";
import { parseAorArea } from "@/lib/aor-area";
import ReportSettingsPanel from "@/components/admin/ReportSettingsPanel";
import AcronymsPanel from "@/components/admin/AcronymsPanel";
import { listAcronymsForAdmin } from "@/lib/acronyms-db";
import LearnedTermsPanel from "@/components/admin/LearnedTermsPanel";
import OwnModelPanel from "@/components/admin/OwnModelPanel";
import { MIN_HIDE_EXAMPLES, MIN_STORIES, type StoryModel } from "@/lib/story-model";
import { setLearned, learnedTypeWords, type LearnedTerm } from "@/lib/learned";
import { resolveReportSettings } from "@/lib/report-settings";
import { loadHistoryIndex } from "@/lib/history-index";
import { allRuleLists, applyRuleWords, countNotUseful, listRecentNotUseful } from "@/lib/rule-words-store";
import RuleWordsPanel from "@/components/admin/RuleWordsPanel";

export default async function SourcesStation({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  // The one station a reports-only operator may open — see `lib/admin.ts`.
  const operator = await requireReportsAccess();
  const t = await getTranslations({ locale, namespace: "admin.reports" });

  const { data: reports, preview } = await getRecentReports(30);
  const sources = await listCombinedSources();
  // The shared keyword-fetching setup; none saved yet reads as empty.
  const saved = await prisma.newsWatchlist
    .findUnique({ where: { id: "default" } })
    .catch(() => null);
  const watchlist = {
    includeKeywords: saved?.includeKeywords ?? [],
    excludeKeywords: saved?.excludeKeywords ?? [],
    sourceUrls: saved?.sourceUrls ?? [],
    searchArticles: saved?.searchArticles ?? false,
  };

  // Report clients — a table that does not exist until its migration runs,
  // so a missing table reads as none rather than breaking the station.
  const clients = await prisma.reportClient
    .findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        logoType: true,
        emergencyNumbers: true,
        aorName: true,
        aorGovernorates: true,
        aorArea: true,
        portalEmails: true,
        updatedAt: true,
      },
    })
    .then((rows) =>
      rows.map(({ logoType, updatedAt, aorArea, ...row }) => ({
        ...row,
        aorArea: parseAorArea(aorArea),
        hasLogo: Boolean(logoType),
        updatedAt: updatedAt.toISOString(),
      })),
    )
    .catch(() => []);

  // What the auto-filing learned from corrections — none yet (or no table yet) reads as nothing.
  const learnedRows = await prisma.learnedTerm.findMany({ orderBy: [{ kind: "asc" }, { hits: "desc" }] }).catch(() => []);
  const learned: LearnedTerm[] = learnedRows.map((row) => ({
    kind: row.kind === "place" ? "place" : "type",
    phrase: row.phrase,
    value: row.value,
    hits: row.hits,
    governorate: row.governorate,
    latitude: row.latitude,
    longitude: row.longitude,
  }));
  setLearned(learned);
  const activeWords = learnedTypeWords();
  // The admin's changes to the word rules, applied here too so the server's filing matches.
  const ruleWords = await applyRuleWords();
  // Headlines marked "Not useful" lately: hidden from the fetch list (a homepage keeps a story a few days).
  const notUseful = await listRecentNotUseful();
  const notUsefulTotal = await countNotUseful();

  // Harekar's own model — none trained yet (or no table yet) reads as not started.
  const [storyCount, modelRow] = await Promise.all([
    prisma.reportEvent.count().catch(() => 0),
    prisma.storyModel.findUnique({ where: { id: "default" } }).catch(() => null),
  ]);
  const ownModel = (modelRow?.data ?? null) as StoryModel | null;

  // Every saved report for History's columns; an index that cannot load reads as none.
  const historyEntries = await loadHistoryIndex().catch((error) => {
    console.error("Could not load the History index", error);
    return [];
  });

  // Report settings — none saved yet (or no table yet) reads as the defaults.
  const reportLogos = await listReportLogos();
  const acronymList = await listAcronymsForAdmin();
  const reportSettings = await prisma.reportSettings
    .findUnique({ where: { id: "default" }, select: { data: true, updatedAt: true } })
    .catch(() => null);

  return (
    <>
      <header className="mb-6">
        <h1 className="font-display text-bone text-3xl font-light">
          {t("title")}
        </h1>
        <p className="text-bone/55 mt-2 max-w-2xl text-sm leading-relaxed">
          {t("intro")}
        </p>
      </header>

      <ReportConsole
        reports={reports}
        canGenerate={!preview}
        sources={sources}
        watchlist={watchlist}
        clients={clients.map(({ id, name, hasLogo }) => ({ id, name, hasLogo }))}
        learned={learned}
        historyEntries={historyEntries}
        sourceLinks={resolveReportSettings(reportSettings?.data).sourceLinks}
        defaultLook={resolveReportSettings(reportSettings?.data).style}
        reportLogos={reportLogos}
        acronymCount={acronymList.length}
        acronyms={acronymList.map(({ term, definition }) => ({ term, definition }))}
        ruleWords={ruleWords}
        relevanceModel={ownModel?.relevance?.active ? ownModel.relevance : null}
        notUseful={notUseful}
      />
      <div className="mt-6">
        <ReportClientsPanel clients={clients} />
      </div>
      <div className="mt-6">
        <ReportSettingsPanel
          initial={resolveReportSettings(reportSettings?.data)}
          photoVersion={reportSettings?.updatedAt.toISOString() ?? "default"}
          logos={reportLogos}
        />
      </div>
      <div className="mt-6">
        <AcronymsPanel initial={acronymList} />
      </div>
      <div className="mt-6">
        <OwnModelPanel
          status={{
            stories: storyCount,
            needed: MIN_STORIES,
            trainedAt: ownModel?.trainedAt ?? null,
            fields: (["classification", "category"] as const).flatMap((field) => {
              const f = ownModel?.fields[field];
              return f
                ? [{ field, trainedOn: f.trainedOn, accuracy: f.accuracy, rulesAccuracy: f.rulesAccuracy, combinedAccuracy: f.combinedAccuracy, active: f.active }]
                : [];
            }),
            relevance: {
              marked: notUsefulTotal,
              needed: MIN_HIDE_EXAMPLES,
              model: ownModel?.relevance
                ? {
                    accuracy: ownModel.relevance.accuracy,
                    rulesAccuracy: ownModel.relevance.rulesAccuracy,
                    combinedAccuracy: ownModel.relevance.combinedAccuracy,
                    active: ownModel.relevance.active,
                  }
                : null,
            },
          }}
        />
      </div>
      <div className="mt-6">
        <RuleWordsPanel lists={allRuleLists()} initial={ruleWords} canEdit={operator.isAdmin} />
      </div>
      <div className="mt-6">
        <LearnedTermsPanel
          rows={learnedRows.map((row) => ({
            id: row.id,
            kind: row.kind === "place" ? "place" : "type",
            phrase: row.phrase,
            value: row.value,
            hits: row.hits,
            governorate: row.governorate,
            active: row.kind === "place" || activeWords.get(row.phrase) === row.value,
          }))}
        />
      </div>
    </>
  );
}
