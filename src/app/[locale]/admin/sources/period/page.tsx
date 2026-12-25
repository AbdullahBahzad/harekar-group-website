import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireReportsAccess } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import { listReportLogos } from "@/lib/report-logos";
import { loadAcronyms } from "@/lib/acronyms-db";
import { isDay, periodFor, PERIOD_KINDS, type PeriodKind } from "@/lib/report-periods";
import { reportToday } from "@/lib/report-day";
import { Link } from "@/i18n/navigation";
import PeriodEditor from "@/components/report-editor/PeriodEditor";
import { loadPeriodDraft } from "../editor-actions";

/**
 * The report editor for a period report — Weekly, Monthly, Six-month,
 * Yearly or custom dates (client brief, 22 Dec 2026, page 12): the same
 * editor as the Daily report, pre-filled from the period's Daily reports,
 * published here so downloads, the portal and emails print it.
 */
export default async function PeriodReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireReportsAccess();
  const t = await getTranslations({ locale, namespace: "admin.reports.editor" });
  const q = await searchParams;
  const one = (key: string) => (typeof q[key] === "string" ? (q[key] as string) : "");

  const kind = (PERIOD_KINDS as readonly string[]).includes(one("kind")) ? (one("kind") as PeriodKind) : "WEEKLY";
  const today = reportToday();
  const fromParam = isDay(one("from")) ? one("from") : today;
  const toParam = isDay(one("to")) ? one("to") : fromParam;
  const period = kind === "CUSTOM" ? periodFor("CUSTOM", fromParam, toParam) : periodFor(kind, fromParam);
  const clientId = /^[A-Za-z0-9_-]{1,64}$/.test(one("client")) ? one("client") : null;

  const [clients, logos, acronyms] = await Promise.all([
    prisma.reportClient
      .findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, logoType: true } })
      .then((rows) => rows.map((r) => ({ id: r.id, name: r.name, hasLogo: Boolean(r.logoType) })))
      .catch(() => []),
    listReportLogos(),
    loadAcronyms(),
  ]);
  const loaded = period ? await loadPeriodDraft(period.kind, period.from, period.to, clientId) : null;

  return (
    <>
      <header className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="font-display text-bone text-3xl font-light">{t("periodTitle")}</h1>
          <p className="text-bone/55 mt-1 max-w-2xl text-sm">{t("periodIntro")}</p>
        </div>
        <Link href="/admin/sources" className="border-bone/26 text-bone/70 hover:border-gold border px-3 py-2 text-xs">
          {t("backToReports")}
        </Link>
      </header>
      {loaded && loaded.status === "ok" ? (
        <PeriodEditor
          key={`${loaded.draft.kind}:${loaded.draft.from}:${loaded.draft.to}:${clientId ?? ""}`}
          initial={loaded.draft}
          storedId={loaded.storedId}
          clients={clients}
          logos={logos}
          acronymCount={acronyms.length}
          acronyms={acronyms.map(({ term, definition }) => ({ term, definition }))}
        />
      ) : (
        <p className="text-status-critical text-sm">{t("badPeriod")}</p>
      )}
    </>
  );
}
