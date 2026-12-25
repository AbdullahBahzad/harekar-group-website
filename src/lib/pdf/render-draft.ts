import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { loadAcronyms } from "@/lib/acronyms-db";
import { acronymsUsedIn, type Acronym } from "@/lib/pdf/acronyms";
import { recolorLogo } from "@/lib/pdf/logo-color";
import { clientLogoOverride, harekarLogoFor, type LogoChoice } from "@/lib/report-logos";
import { loadCoverPhoto, loadReportSettings } from "@/lib/report-settings-store";
import { designForLayout } from "@/lib/report-presets";
import type { Prisma } from "@prisma/client";
import { EMPTY_LAYOUT, coverBoxesOf, imageIdsOf, isPeriodKind, printedPages, resolveLayout, type PresetDesign } from "@/lib/report-design";
import { fullMatrix, resolveDraft, type ReportDraft } from "@/lib/report-draft";
import { storableRich } from "@/lib/rich-text";
import type { ReportStyle } from "@/lib/report-style";
import { orderReportEvents } from "@/lib/report-order";
import { periodFor, periodLabel, type Period } from "@/lib/report-periods";
import { buildTrends } from "@/lib/report-trends";
import { eventToItem, REPORT_WITH_EVENTS, reportContentOf } from "@/lib/report-load";
import { THREAT_LEVELS, type GovernorateKey, type ThreatLevel } from "@/lib/report-shape";
import { formatCoverDate } from "./render-report-pdf";
import { renderReportWithLook } from "./report-look";
import { ReportDocument } from "./report-document";
import { PeriodReportDocument } from "./period-document";
import { CommandDocument } from "./command-document";
import { loadReportClient } from "./extra-reports";
import type { ElementContext, PrintElement } from "./elements-pdf";

/**
 * Every report PDF made from a `ReportDraft` — a saved Daily report, a
 * published period report, one made automatically for a period, or the
 * editor's unsaved draft for its "Final report" view. One function, so the
 * Final view, the download, the email and the portal all print the same.
 * Importing `render-report-pdf` registers the report fonts.
 */

export type RenderDraftOptions = {
  withSources: boolean;
  /** Design mode: the unsaved design being edited, instead of the report's saved preset. */
  design?: PresetDesign | null;
  /** A look for this one download (History → export), over the design's. */
  look?: ReportStyle | null;
  /** Per-download logo choices (`hlogo` / `clogo`). */
  logos?: LogoChoice;
  /** A Daily downloaded "for" a client: that client's logo on the cover. */
  downloadClientId?: string | null;
};

const COVER_PHOTO_PATH = path.join(process.cwd(), "public", "pdf", "erbil-citadel.jpg");

type StoredImage = { data: Buffer; type: string; width: number; height: number };

async function loadImages(ids: string[]): Promise<Map<string, StoredImage>> {
  if (ids.length === 0) return new Map();
  const rows = await prisma.reportImage
    .findMany({ where: { id: { in: ids } }, select: { id: true, data: true, type: true, width: true, height: true } })
    .catch(() => []);
  return new Map(rows.map((row) => [row.id, { data: Buffer.from(row.data), type: row.type, width: row.width, height: row.height }]));
}

/** An image cut to its crop (fractions of the picture), as PNG/JPEG bytes. */
async function cropped(image: StoredImage, crop: PrintElement["crop"]): Promise<Buffer> {
  if (!crop || (crop.x === 0 && crop.y === 0 && crop.w === 1 && crop.h === 1)) return image.data;
  const left = Math.round(crop.x * image.width);
  const top = Math.round(crop.y * image.height);
  const width = Math.max(1, Math.min(image.width - left, Math.round(crop.w * image.width)));
  const height = Math.max(1, Math.min(image.height - top, Math.round(crop.h * image.height)));
  try {
    return await sharp(image.data).extract({ left, top, width, height }).toBuffer();
  } catch {
    return image.data;
  }
}

/** The acronyms a report prints: all, or only those its stories use. */
function acronymsFor(list: Acronym[], mode: "all" | "used", draft: ReportDraft): Acronym[] {
  if (mode !== "used") return list;
  return acronymsUsedIn(list, [
    draft.summary,
    ...draft.items.flatMap((item) => [item.title, item.body, item.classification ?? "", item.shortSummary ?? ""]),
  ]);
}

const rank = (level: ThreatLevel) => THREAT_LEVELS.indexOf(level);

/** North Iraq's level for a period: the highest risk of its governorates in the matrix, else Iraq-wide. */
export function northThreatOf(draft: Pick<ReportDraft, "governorates" | "iraqThreat" | "northThreat">): ThreatLevel {
  if (draft.northThreat) return draft.northThreat;
  const north = draft.governorates.filter((row) => ["NINAWA", "KIRKUK", "SALAH_AL_DIN"].includes(row.governorate)).map((row) => row.risk);
  return north.length > 0 ? north.reduce((a, b) => (rank(b) > rank(a) ? b : a)) : draft.iraqThreat;
}

const DAY = 86_400_000;
const shift = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** The period just before: the previous week, month, half-year or year, or as many days before custom dates. */
export function previousPeriod(period: Period): { from: string; to: string } {
  const dayBefore = shift(period.from, -1);
  if (period.kind !== "CUSTOM") return periodFor(period.kind, dayBefore)!;
  const length = Math.round((Date.parse(`${period.to}T00:00:00Z`) - Date.parse(`${period.from}T00:00:00Z`)) / DAY);
  return { from: shift(dayBefore, -length), to: dayBefore };
}

export async function renderDraftPdf(draft: ReportDraft, options: RenderDraftOptions): Promise<Buffer> {
  const { design } = options.design ? { design: options.design } : await designForLayout(draft.kind, draft.layout);
  const settings = await loadReportSettings();
  const layout = draft.layout;
  const [images, acronymList, logo, override] = await Promise.all([
    loadImages(imageIdsOf(design, layout)),
    loadAcronyms(),
    // In the design's logo colour (own colours, white or black).
    harekarLogoFor(options.logos?.harekar ?? null, design.harekarLogoId).then((bytes) => recolorLogo(bytes, design.logoColor)),
    clientLogoOverride(options.logos?.client),
  ]);

  // Cover photo: this report's, else the design's, else Report settings' upload, else the template's.
  const photoId = layout.coverPhotoId ?? design.coverPhotoId;
  // A photo picked for this report always prints; otherwise the design can have none.
  const coverPhoto =
    !layout.coverPhotoId && design.coverPhotoOff
      ? null
      : (photoId && images.get(photoId)?.data) || (await loadCoverPhoto())?.data || (await readFile(COVER_PHOTO_PATH));
  const boxes = coverBoxesOf(design, draft.kind);

  const client = isPeriodKind(draft.kind) ? await loadReportClient(draft.clientId) : null;
  // Client logo: a per-download choice wins; then this report's choice (off by default);
  // a Daily downloaded for a client shows theirs; a period report keeps its client's own.
  let clientLogo: Buffer | null = null;
  if (override !== undefined) clientLogo = override;
  else if (layout.clientLogo && "imageId" in layout.clientLogo) clientLogo = images.get(layout.clientLogo.imageId)?.data ?? null;
  else if (layout.clientLogo && "clientId" in layout.clientLogo) clientLogo = (await loadReportClient(layout.clientLogo.clientId))?.logo ?? null;
  else if (options.downloadClientId) clientLogo = (await loadReportClient(options.downloadClientId))?.logo ?? null;
  else if (client) clientLogo = client.logo ?? null;

  const elements: PrintElement[] = await Promise.all(
    [...design.elements, ...layout.elements].map(async (element) => {
      const image = element.imageId ? images.get(element.imageId) : undefined;
      return { ...element, image: image ? await cropped(image, element.crop) : null };
    }),
  );
  const acronyms = acronymsFor(acronymList, layout.acronymsPrint ?? design.acronymsPrint, draft);
  const { numbered } = orderReportEvents(draft.items);
  const risk = Object.fromEntries(draft.governorates.map((g) => [g.governorate, g.risk])) as Partial<Record<GovernorateKey, ThreatLevel>>;
  const ctx: ElementContext = {
    accent: design.accent,
    dark: design.dark,
    ink: design.style.colors.text,
    font: [design.style.font, "NotoNaskhArabic"],
    events: numbered,
    risk,
    threatColors: design.threatColors,
  };
  const coverTitle = layout.title ?? design.coverTitle;
  const date = new Date(`${draft.date}T00:00:00Z`);

  // Period figures: trends against the period before, from the saved Daily reports.
  let trends: string[] = [];
  if (isPeriodKind(draft.kind)) {
    const period: Period = { kind: draft.kind, from: draft.from, to: draft.to };
    const before = previousPeriod(period);
    const previousRows = await prisma.reportEvent
      .findMany({ where: { occurredOn: { gte: new Date(`${before.from}T00:00:00Z`), lte: new Date(`${before.to}T00:00:00Z`) } } })
      .catch(() => []);
    trends = buildTrends({
      kind: draft.kind,
      current: draft.items,
      previous: previousRows.length > 0 ? uniqueEvents(previousRows.map((row) => ({ item: eventToItem(row) }))).map((e) => e.item) : null,
      aor: client ? { name: client.aorName || client.name, governorates: client.aorGovernorates } : null,
    });
  }

  if (design.base === "command") {
    const kurdistanHigh = rank(draft.kurdistanThreat) >= 2;
    const doc = CommandDocument({
      kind: draft.kind,
      dateLabel: isPeriodKind(draft.kind) ? periodLabel({ from: draft.from, to: draft.to }) : formatCoverDate(date),
      coverTitle,
      kurdistanThreat: draft.kurdistanThreat,
      iraqThreat: draft.iraqThreat,
      northThreat: isPeriodKind(draft.kind) ? northThreatOf(draft) : null,
      politicalKurdistan: draft.politicalKurdistan,
      politicalIraq: draft.politicalIraq,
      weather: draft.weather,
      summary: draft.summary,
      summaryHtml: draft.summaryHtml,
      items: draft.items,
      governorates: draft.governorates,
      hiddenGovernorates: layout.hiddenGovernorates,
      withSources: options.withSources && (!isPeriodKind(draft.kind) || settings.sourceLinks[draft.kind]),
      design: options.look ? { ...design, style: options.look } : design,
      logo,
      coverPhoto,
      clientLogo,
      clientName: client?.name ?? null,
      acronyms,
      elements,
      periodSummary: isPeriodKind(draft.kind)
        ? { kurdistan: kurdistanHigh ? settings.summary.kurdistanHigh : settings.summary.kurdistan, iraq: settings.summary.iraq, trends: settings.summary.showTrends ? trends : [] }
        : undefined,
    });
    return Buffer.from(await renderToBuffer(doc as Parameters<typeof renderToBuffer>[0]));
  }

  if (!isPeriodKind(draft.kind)) {
    const doc = ReportDocument({
      date,
      dateLabel: formatCoverDate(date),
      kurdistanThreat: draft.kurdistanThreat,
      iraqThreat: draft.iraqThreat,
      politicalKurdistan: draft.politicalKurdistan || null,
      politicalIraq: draft.politicalIraq || null,
      weather: draft.weather || null,
      executiveSummary: draft.summary || null,
      summaryHtml: draft.summaryHtml || null,
      items: draft.items,
      governorates: draft.governorates,
      withSources: options.withSources,
      logo,
      coverPhoto,
      boxes,
      logoCard: design.logoCard,
      clientLogo,
      acronyms,
      emergency: design.emergency.line,
      emergencyEmail: design.emergency.email,
      coverTitle,
      pages: printedPages(design),
      customPages: design.customPages,
      hiddenGovernorates: layout.hiddenGovernorates,
      contactBlock: design.contactBlock,
      elements,
      elementContext: ctx,
    });
    return renderReportWithLook(doc, "daily", options.look ?? design.style);
  }

  // Classic period report: Report settings' wording, with the design's titles, contacts and page order.
  const cfg = {
    ...settings,
    titles: { ...settings.titles, ...design.pageTitles },
    contacts: { ...settings.contacts, emergency: design.emergency.line, emails: design.emergency.email },
  };
  const doc = PeriodReportDocument({
    dailyLook: design.periodLook === "daily",
    kind: draft.kind,
    from: draft.from,
    to: draft.to,
    events: draft.items.map((item) => ({ item, day: item.day ?? draft.to })),
    trends,
    kurdistanThreat: draft.kurdistanThreat,
    iraqThreat: draft.iraqThreat,
    northThreat: northThreatOf(draft),
    governorates: draft.governorates,
    politicalKurdistan: draft.politicalKurdistan || null,
    politicalIraq: draft.politicalIraq || null,
    weather: draft.weather || null,
    client,
    withSources: options.withSources && settings.sourceLinks[draft.kind],
    settings: cfg,
    logo,
    coverPhoto,
    boxes,
    logoCard: design.logoCard,
    clientLogo,
    acronyms,
    pageOrder: printedPages(design),
    customPages: design.customPages,
    coverTitle,
    elements,
    elementContext: ctx,
    summary: draft.summary,
    summaryHtml: draft.summaryHtml,
  });
  return renderReportWithLook(doc, "period", options.look ?? design.style);
}

/* ---- drafts from what is stored ---------------------------------------------------- */

type DailyRow = Prisma.DailyReportGetPayload<{ include: typeof REPORT_WITH_EVENTS }>;

/** A saved Daily report as a draft: its stories, formatted copies and layout. */
export function draftFromDailyReport(report: DailyRow): ReportDraft {
  const stored = (report.content ?? {}) as { rich?: { summary?: unknown; bodies?: unknown }; layout?: unknown };
  const rich = stored.rich ?? {};
  const bodies = Array.isArray(rich.bodies) ? rich.bodies : [];
  const layout = resolveLayout(stored.layout);
  const content = reportContentOf(report);
  const day = report.date.toISOString().slice(0, 10);
  const summary = report.executiveSummary ?? "";
  return {
    kind: "DAILY",
    date: day,
    from: day,
    to: day,
    clientId: null,
    kurdistanThreat: report.kurdistanThreat as ThreatLevel,
    iraqThreat: report.iraqThreat as ThreatLevel,
    northThreat: null,
    politicalKurdistan: report.politicalKurdistan ?? "",
    politicalIraq: report.politicalIraq ?? "",
    weather: report.weather ?? "",
    summary,
    summaryHtml: typeof rich.summary === "string" ? (storableRich(summary, rich.summary) ?? "") : "",
    items: content.items.map((item, i) => ({
      ...item,
      bodyHtml: typeof bodies[i] === "string" ? storableRich(item.body, bodies[i] as string) : null,
      section: layout.sections[i] ?? null,
      day,
    })),
    governorates: fullMatrix(content.governorates),
    layout,
  };
}

/**
 * One entry per story: the same article saved in several daily reports
 * (it stays on a news homepage for days) is shown once, on the first day it
 * was reported. Matched by its link, or by its headline when it has none.
 */
export function uniqueEvents<T extends { item: { url: string | null; title: string } }>(events: T[]): T[] {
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

/**
 * A period report made from the Daily reports of its period (the client's
 * rule): every story once, the threat levels, political situation, weather
 * and risk matrix of the latest Daily report. The editor starts from this.
 */
export async function buildPeriodDraft(period: Period, clientId: string | null): Promise<ReportDraft> {
  const range = { gte: new Date(`${period.from}T00:00:00Z`), lte: new Date(`${period.to}T00:00:00Z`) };
  const [rows, latest] = await Promise.all([
    prisma.reportEvent.findMany({ where: { occurredOn: range }, orderBy: [{ occurredOn: "asc" }, { position: "asc" }] }).catch(() => []),
    prisma.dailyReport
      .findFirst({ where: { date: range }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], include: REPORT_WITH_EVENTS })
      .catch(() => null),
  ]);
  const events = uniqueEvents(rows.map((row) => ({ item: eventToItem(row), day: row.occurredOn.toISOString().slice(0, 10) })));
  const governorates = latest ? reportContentOf(latest).governorates : undefined;
  const iraqThreat = (latest?.iraqThreat as ThreatLevel | undefined) ?? "HIGH";
  const draft: ReportDraft = {
    kind: period.kind,
    date: period.to,
    from: period.from,
    to: period.to,
    clientId,
    kurdistanThreat: (latest?.kurdistanThreat as ThreatLevel | undefined) ?? "MODERATE",
    iraqThreat,
    northThreat: null,
    politicalKurdistan: latest?.politicalKurdistan ?? "",
    politicalIraq: latest?.politicalIraq ?? "",
    weather: latest?.weather ?? "",
    summary: "",
    summaryHtml: "",
    items: events.map(({ item, day }) => ({ ...item, day })),
    governorates: fullMatrix(governorates),
    layout: EMPTY_LAYOUT,
  };
  draft.northThreat = governorates ? northThreatOf({ ...draft, northThreat: null }) : null;
  return draft;
}

/** The published period report for a period and client (or the one for all clients), if there is one. */
export async function storedPeriodDraft(period: Period, clientId: string | null): Promise<{ id: string; draft: ReportDraft } | null> {
  const where = { kind: period.kind, from: new Date(`${period.from}T00:00:00Z`), to: new Date(`${period.to}T00:00:00Z`) };
  const rows = await prisma.periodReport
    .findMany({ where: { ...where, OR: [{ clientId }, { clientId: null }] }, orderBy: { updatedAt: "desc" } })
    .catch(() => []);
  const row = rows.find((r) => r.clientId === clientId) ?? rows.find((r) => r.clientId === null);
  if (!row) return null;
  const draft = resolveDraft(row.content);
  if (!draft) return null;
  return { id: row.id, draft: { ...draft, kind: period.kind, from: period.from, to: period.to, date: period.to, clientId: clientId ?? draft.clientId } };
}
