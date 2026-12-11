import { clientLogoOverride, type LogoChoice } from "@/lib/report-logos";
import { baghdadTime } from "@/lib/history-index";
import { loadReportSettings } from "@/lib/report-settings-store";
import { decodeLook, type ReportStyle } from "@/lib/report-style";
import { prisma } from "@/lib/prisma";
import { renderReportPdf } from "@/lib/pdf/render-report-pdf";
import { reportEmailFilename } from "@/lib/report-email";
import type { ThreatLevel } from "@/lib/reports";
import { REPORT_WITH_EVENTS, reportContentOf } from "@/lib/report-load";

/**
 * Loads a saved report and renders it as the branded PDF — shared by the
 * console and portal downloads and the email action, so a render failure is
 * handled once rather than once per caller.
 *
 * `withSources` picks between the report's two versions: identical content,
 * with or without each event's source link.
 */
export async function renderSavedReportPdf(
  id: string,
  {
    withSources,
    clientId,
    look,
    logos = {},
  }: { withSources: boolean; clientId?: string | null; look?: ReportStyle | null; logos?: LogoChoice },
): Promise<{ dateLabel: string; filename: string; pdf: Buffer } | null> {
  const report = await prisma.dailyReport.findUnique({
    where: { id },
    include: REPORT_WITH_EVENTS,
  });
  if (!report) return null;

  const content = reportContentOf(report);
  // A client's logo for the cover; an unknown id or a client without a logo
  // simply prints none.
  const client = clientId
    ? await prisma.reportClient
        .findUnique({ where: { id: clientId }, select: { logoData: true } })
        .catch(() => null)
    : null;
  // Several reports on one date: the time it was made (Baghdad) tells the files apart.
  const sameDay = await prisma.dailyReport.count({ where: { date: report.date } }).catch(() => 1);
  // A library logo (or none) in the client's place, when the download asked.
  const override = await clientLogoOverride(logos.client);
  const day = report.date.toISOString().slice(0, 10);
  const dateLabel = sameDay > 1 ? `${day} ${baghdadTime(report.createdAt)}` : day;

  const pdf = Buffer.from(
    await renderReportPdf({
      date: report.date,
      kurdistanThreat: report.kurdistanThreat as ThreatLevel,
      iraqThreat: report.iraqThreat as ThreatLevel,
      politicalKurdistan: report.politicalKurdistan,
      politicalIraq: report.politicalIraq,
      weather: report.weather,
      executiveSummary: report.executiveSummary,
      items: content.items,
      governorates: content.governorates ?? [],
      withSources,
      clientLogo: override !== undefined ? override : client?.logoData ? Buffer.from(client.logoData) : null,
      look,
      harekarLogo: logos.harekar,
    }),
  );

  return { dateLabel, filename: reportEmailFilename(dateLabel.replace(" ", "-").replace(":", ""), withSources), pdf };
}

/**
 * `?look=` — a look for this one download (admin only), over the default
 * from Report settings. Null = the default.
 */
export async function requestedLook(request: Request): Promise<ReportStyle | null> {
  const value = new URL(request.url).searchParams.get("look");
  if (!value) return null;
  const settings = await loadReportSettings();
  return decodeLook(value, settings.style);
}

/** `?sources=0` asks for the version without source links; anything else gets them. */
export function wantsSources(request: Request): boolean {
  return new URL(request.url).searchParams.get("sources") !== "0";
}
