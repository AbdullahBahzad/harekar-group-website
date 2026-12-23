import type { LogoChoice } from "@/lib/report-logos";
import { baghdadTime } from "@/lib/history-index";
import { loadReportSettings } from "@/lib/report-settings-store";
import { decodeLook, type ReportStyle } from "@/lib/report-style";
import { prisma } from "@/lib/prisma";
import { draftFromDailyReport, renderDraftPdf } from "@/lib/pdf/render-draft";
import { reportEmailFilename } from "@/lib/report-email";
import { REPORT_WITH_EVENTS } from "@/lib/report-load";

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

  // Several reports on one date: the time it was made (Baghdad) tells the files apart.
  const sameDay = await prisma.dailyReport.count({ where: { date: report.date } }).catch(() => 1);
  const day = report.date.toISOString().slice(0, 10);
  const dateLabel = sameDay > 1 ? `${day} ${baghdadTime(report.createdAt)}` : day;
  // Printed with the preset version it was made with (`content.layout`).
  const pdf = await renderDraftPdf(draftFromDailyReport(report), { withSources, look, logos, downloadClientId: clientId });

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
