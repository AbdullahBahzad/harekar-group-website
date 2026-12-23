import { clientLogoOverride, type LogoChoice } from "@/lib/report-logos";
import { renderReportWithLook } from "./report-look";
import type { ReportStyle } from "@/lib/report-style";
import { prisma } from "@/lib/prisma";
import { parseAorArea } from "@/lib/aor-area";
import { loadReportSettings } from "@/lib/report-settings-store";
import { REPORT_WITH_EVENTS, reportContentOf } from "@/lib/report-load";
import { GOVERNORATES, type GovernorateKey, type ThreatLevel } from "@/lib/report-shape";
import { PERIOD_TITLE, type Period } from "@/lib/report-periods";
import { formatCoverDate, readReportAssets } from "./render-report-pdf";
import { ShortSummariesDocument, type ReportClientInfo } from "./short-summaries-document";
import { buildPeriodDraft, renderDraftPdf, storedPeriodDraft } from "./render-draft";

/**
 * The Short Summaries and the period reports (weekly, monthly, yearly,
 * custom dates), rendered on demand. Period reports are built from the Daily
 * Security Reports only — the client's rule — which is what the event table
 * holds. Importing `render-report-pdf` also registers the report fonts.
 */

const GOVERNORATE_KEYS = new Set<string>(GOVERNORATES.map((g) => g.key));

export async function loadReportClient(id: string | null | undefined): Promise<ReportClientInfo | null> {
  if (!id) return null;
  const row = await prisma.reportClient.findUnique({ where: { id } }).catch(() => null);
  if (!row) return null;
  return {
    name: row.name,
    emergencyNumbers: row.emergencyNumbers,
    aorName: row.aorName,
    aorGovernorates: row.aorGovernorates.filter((g): g is GovernorateKey => GOVERNORATE_KEYS.has(g)),
    aorArea: parseAorArea(row.aorArea),
    logo: row.logoData ? Buffer.from(row.logoData) : null,
  };
}

const slug = (value: string) => value.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").toUpperCase();

export async function renderShortSummariesPdf(
  reportId: string,
  clientId: string | null,
  look?: ReportStyle | null,
  logos: LogoChoice = {},
): Promise<{ filename: string; pdf: Buffer } | null> {
  const report = await prisma.dailyReport.findUnique({ where: { id: reportId }, include: REPORT_WITH_EVENTS });
  if (!report) return null;
  const [client, { logo }, settings, clientLogo] = await Promise.all([
    loadReportClient(clientId),
    readReportAssets(logos.harekar),
    loadReportSettings(),
    clientLogoOverride(logos.client),
  ]);
  const day = report.date.toISOString().slice(0, 10);
  const pdf = await renderReportWithLook(
    ShortSummariesDocument({
      date: report.date,
      dateLabel: formatCoverDate(report.date),
      kurdistanThreat: report.kurdistanThreat as ThreatLevel,
      iraqThreat: report.iraqThreat as ThreatLevel,
      items: reportContentOf(report).items,
      client,
      logo,
      clientLogo,
      harekarEmergency: settings.contacts.emergency,
    }),
    "short",
    look ?? settings.style,
  );
  return { filename: `Short_Summaries_of_Major_Events_in_Kurdistan.${day}.pdf`, pdf: Buffer.from(pdf) };
}

/**
 * A period report as its PDF: the published one for this period and client
 * when there is one (made in the report editor), otherwise one made now from
 * the period's Daily reports with the kind's default design.
 */
export async function renderPeriodReportPdf(
  period: Period,
  {
    clientId,
    withSources,
    look,
    logos = {},
  }: { clientId: string | null; withSources: boolean; look?: ReportStyle | null; logos?: LogoChoice },
): Promise<{ filename: string; pdf: Buffer }> {
  const [stored, settings, client] = await Promise.all([storedPeriodDraft(period, clientId), loadReportSettings(), loadReportClient(clientId)]);
  const draft = stored?.draft ?? (await buildPeriodDraft(period, clientId));
  const pdf = await renderDraftPdf(draft, { withSources, look, logos });
  const links = withSources && settings.sourceLinks[period.kind];
  const who = client ? `_${slug(client.name)}` : "";
  const filename = `${slug(PERIOD_TITLE[period.kind])}${who}.${period.from}_${period.to}${links ? "" : "_no_sources"}.pdf`;
  return { filename, pdf };
}

/** A saved Short Summaries report (`ShortSummary`), as its PDF. A `clientId` given here replaces the one it was made for. */
export async function renderSavedShortSummaryPdf(
  id: string,
  {
    clientId,
    portalClientId,
    look,
    logos = {},
  }: { clientId?: string | null; portalClientId?: string | null; look?: ReportStyle | null; logos?: LogoChoice } = {},
): Promise<{ filename: string; pdf: Buffer } | null> {
  const row = await prisma.shortSummary.findUnique({ where: { id } }).catch(() => null);
  if (!row) return null;
  // In the portal, only Short Summaries made for no client or for the viewer's own client.
  if (portalClientId !== undefined && row.clientId && row.clientId !== portalClientId) return null;
  const [client, { logo }, settings, clientLogo] = await Promise.all([
    loadReportClient(clientId === undefined ? row.clientId : clientId),
    readReportAssets(logos.harekar),
    loadReportSettings(),
    clientLogoOverride(logos.client),
  ]);
  const day = row.date.toISOString().slice(0, 10);
  const items = (Array.isArray(row.items) ? row.items : []) as unknown as Parameters<typeof ShortSummariesDocument>[0]["items"];
  const pdf = await renderReportWithLook(
    ShortSummariesDocument({
      date: row.date,
      dateLabel: formatCoverDate(row.date),
      kurdistanThreat: row.kurdistanThreat as ThreatLevel,
      iraqThreat: row.iraqThreat as ThreatLevel,
      items,
      client,
      logo,
      clientLogo,
      harekarEmergency: settings.contacts.emergency,
    }),
    "short",
    look ?? settings.style,
  );
  const who = client ? `_${slug(client.name)}` : "";
  return { filename: `Short_Summaries_of_Major_Events_in_Kurdistan${who}.${day}.pdf`, pdf: Buffer.from(pdf) };
}
