import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireReportsAccess } from "@/lib/admin";
import ReportConsole from "@/components/admin/ReportConsole";
import { getRecentReports } from "@/lib/dashboard-reports";
import { listCombinedSources } from "@/lib/report-sources-db";
import { prisma } from "@/lib/prisma";
import ReportClientsPanel from "@/components/admin/ReportClientsPanel";
import { parseAorArea } from "@/lib/aor-area";
import ReportSettingsPanel from "@/components/admin/ReportSettingsPanel";
import { resolveReportSettings } from "@/lib/report-settings";

export default async function SourcesStation({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  // The one station a reports-only operator may open — see `lib/admin.ts`.
  await requireReportsAccess();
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

  // Report settings — none saved yet (or no table yet) reads as the defaults.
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
      />
      <div className="mt-6">
        <ReportClientsPanel clients={clients} />
      </div>
      <div className="mt-6">
        <ReportSettingsPanel
          initial={resolveReportSettings(reportSettings?.data)}
          photoVersion={reportSettings?.updatedAt.toISOString() ?? "default"}
        />
      </div>
    </>
  );
}
