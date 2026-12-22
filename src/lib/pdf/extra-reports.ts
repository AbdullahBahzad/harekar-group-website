import { clientLogoOverride, type LogoChoice } from "@/lib/report-logos";
import { renderReportWithLook } from "./report-look";
import type { ReportStyle } from "@/lib/report-style";
import { prisma } from "@/lib/prisma";
import { parseAorArea } from "@/lib/aor-area";
import { loadAcronyms } from "@/lib/acronyms-db";
import { acronymsUsedIn } from "@/lib/pdf/acronyms";
import { loadReportSettings } from "@/lib/report-settings-store";
import { eventToItem, REPORT_WITH_EVENTS, reportContentOf } from "@/lib/report-load";
import { GOVERNORATES, THREAT_LEVELS, type GovernorateKey, type GovernorateRiskEntry, type ThreatLevel } from "@/lib/report-shape";
import { PERIOD_TITLE, periodFor, type Period } from "@/lib/report-periods";
import { buildTrends } from "@/lib/report-trends";
import { formatCoverDate, readReportAssets } from "./render-report-pdf";
import { ShortSummariesDocument, type ReportClientInfo } from "./short-summaries-document";
import { PeriodReportDocument } from "./period-document";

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

const rank = (level: ThreatLevel) => THREAT_LEVELS.indexOf(level);

/**
 * One entry per story: the same article saved in several daily reports
 * (it stays on a news homepage for days) is shown once, on the first day it
 * was reported. Matched by its link, or by its headline when it has none.
 */
function uniqueEvents<T extends { item: { url: string | null; title: string } }>(events: T[]): T[] {
  const seen = new Set<string>();
  return events.filter(({ item }) => {
    const title = item.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    const keys = [item.url ? `u:${item.url.replace(/[?#].*$/, "").replace(/\/$/, "")}` : null, title ? `t:${title}` : null].filter(
      (k): k is string => Boolean(k),
    );
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
}

const DAY = 86_400_000;
const shift = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** The period just before: the previous week, month or year, or the same number of days before custom dates. */
function previousPeriod(period: Period): { from: string; to: string } {
  const dayBefore = shift(period.from, -1);
  if (period.kind !== "CUSTOM") return periodFor(period.kind, dayBefore)!;
  const length = Math.round((Date.parse(`${period.to}T00:00:00Z`) - Date.parse(`${period.from}T00:00:00Z`)) / DAY);
  return { from: shift(dayBefore, -length), to: dayBefore };
}

export async function renderPeriodReportPdf(
  period: Period,
  {
    clientId,
    withSources,
    look,
    logos = {},
  }: { clientId: string | null; withSources: boolean; look?: ReportStyle | null; logos?: LogoChoice },
): Promise<{ filename: string; pdf: Buffer }> {
  const range = { gte: new Date(`${period.from}T00:00:00Z`), lte: new Date(`${period.to}T00:00:00Z`) };
  const before = previousPeriod(period);
  const [rows, previousRows, latest, client, assets, settings, clientLogo, allAcronyms] = await Promise.all([
    prisma.reportEvent.findMany({ where: { occurredOn: range }, orderBy: [{ occurredOn: "asc" }, { position: "asc" }] }),
    prisma.reportEvent.findMany({
      where: { occurredOn: { gte: new Date(`${before.from}T00:00:00Z`), lte: new Date(`${before.to}T00:00:00Z`) } },
      orderBy: [{ occurredOn: "asc" }, { position: "asc" }],
    }),
    prisma.dailyReport.findFirst({ where: { date: range }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], include: REPORT_WITH_EVENTS }),
    loadReportClient(clientId),
    readReportAssets(logos.harekar),
    loadReportSettings(),
    clientLogoOverride(logos.client),
    loadAcronyms(),
  ]);

  const governorates: GovernorateRiskEntry[] = latest ? (reportContentOf(latest).governorates ?? []) : [];
  const iraqThreat = (latest?.iraqThreat as ThreatLevel | undefined) ?? null;
  // North Iraq: the highest risk among its governorates in the latest matrix,
  // otherwise the Iraq-wide level.
  const north = governorates
    .filter((row) => ["NINAWA", "KIRKUK", "SALAH_AL_DIN"].includes(row.governorate))
    .map((row) => row.risk);
  const northThreat = north.length > 0 ? north.reduce((a, b) => (rank(b) > rank(a) ? b : a)) : iraqThreat;

  // Source links only where Report settings allow them for this kind (none on Weekly by default).
  const links = withSources && settings.sourceLinks[period.kind];
  const events = uniqueEvents(rows.map((row) => ({ item: eventToItem(row), day: row.occurredOn.toISOString().slice(0, 10) })));
  const previous = uniqueEvents(previousRows.map((row) => ({ item: eventToItem(row) }))).map((e) => e.item);
  const trends = buildTrends({
    kind: period.kind,
    current: events.map((e) => e.item),
    previous: previousRows.length > 0 ? previous : null,
    aor: client ? { name: client.aorName || client.name, governorates: client.aorGovernorates } : null,
  });

  const pdf = await renderReportWithLook(
    PeriodReportDocument({
      kind: period.kind,
      from: period.from,
      to: period.to,
      events,
      trends,
      kurdistanThreat: (latest?.kurdistanThreat as ThreatLevel | undefined) ?? null,
      iraqThreat,
      northThreat,
      governorates,
      politicalKurdistan: latest?.politicalKurdistan ?? null,
      politicalIraq: latest?.politicalIraq ?? null,
      weather: latest?.weather ?? null,
      client,
      withSources: links,
      settings,
      ...assets,
      clientLogo,
      acronyms:
        settings.acronymsPrint === "used"
          ? acronymsUsedIn(allAcronyms, events.flatMap((e) => [e.item.title, e.item.body, e.item.classification ?? ""]))
          : allAcronyms,
    }),
    "period",
    look ?? settings.style,
  );

  const who = client ? `_${slug(client.name)}` : "";
  const filename = `${slug(PERIOD_TITLE[period.kind])}${who}.${period.from}_${period.to}${links ? "" : "_no_sources"}.pdf`;
  return { filename, pdf: Buffer.from(pdf) };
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
