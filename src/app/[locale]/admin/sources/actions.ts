"use server";

import { storableRich } from "@/lib/rich-text";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  draftReportItems,
  fetchArticleText,
  THREAT_LEVELS,
  REGIONS,
  RISK_TRENDS,
  GOVERNORATES,
  type ThreatLevel,
  type Region,
  type RiskTrend,
  type GovernorateKey,
  type ReportNewsItem,
} from "@/lib/reports";
import {
  EVENT_CLASSIFICATIONS,
  EVENT_SEVERITIES,
  MANUAL_FIELDS,
  REPORT_CATEGORIES,
  type EventClassification,
  type EventSeverity,
  type EventPlace,
  type ManualField,
  type ReportCategory,
} from "@/lib/report-shape";
import { inIraq } from "@/lib/report-geo";
import { cleanKeywords, matchKeywords } from "@/lib/keyword-match";
import { isFutureReportDay } from "@/lib/report-day";
import { autoFile } from "@/lib/auto-file";
import { cleanEvent, repeatedLines } from "@/lib/clean-saved-events";
import { applyLearned, learnFromItems } from "@/lib/learn";
import { applyStoryModel, retrainIfStale } from "@/lib/story-model-train";
import { applyRuleWords } from "@/lib/rule-words-store";
import { fetchHeadlines, type Headline } from "@/lib/headlines";
import {
  listCombinedSources,
  type CombinedSource,
} from "@/lib/report-sources-db";
import { renderSavedReportPdf } from "@/lib/pdf/saved-report";
import { resolveLayout, type ReportLayout } from "@/lib/report-design";
import { defaultDesignFor } from "@/lib/report-presets";

async function readLayout(raw: FormDataEntryValue | null): Promise<ReportLayout> {
  let parsed: unknown = null;
  try {
    parsed = typeof raw === "string" && raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  const layout = resolveLayout(parsed);
  if (layout.presetId && layout.presetVersion != null) return layout;
  const { presetId, version } = await defaultDesignFor("DAILY");
  return { ...layout, presetId, presetVersion: version };
}
import { sendMail } from "@/lib/mail";
export type { CombinedSource };

/**
 * Every mutation re-checks console rights.
 *
 * A server action is a public HTTP endpoint. Guarding only the page that
 * renders the form leaves the action itself callable by anyone who can read
 * its id out of the page source — the check has to live on the action.
 *
 * Wider than the other stations' `assertAdmin`: a reports-only operator
 * (`canManageReports`) may call these actions too, matching the page's own
 * `requireReportsAccess` gate. Named for what it actually checks so that
 * distinction stays visible at every call site below.
 */
async function assertReportsAccess(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true, canManageReports: true },
  });
  if (!user?.isAdmin && !user?.canManageReports) {
    throw new Error("Not authorised");
  }

  return session.user.id;
}

function revalidateReports() {
  revalidatePath("/[locale]/admin/sources", "page");
  // The dashboard carries the report count and the activity feed, both of
  // which a save or delete here changes.
  revalidatePath("/[locale]/admin", "page");
  // Reports are published to subscribers on the intelligence route, so an
  // approval has to reach the page that serves them.
  revalidatePath("/[locale]/(site)/intelligence", "page");
}

/**
 * Fetches the curated sources and asks Claude to write them up.
 *
 * Nothing is persisted here — the draft returns to the browser for the
 * analyst to review, edit, and only then save with `saveReport`.
 */
export async function generateReportDraft(
  formData: FormData,
): Promise<ReportNewsItem[]> {
  await assertReportsAccess();

  const urls = formData.getAll("itemUrl").map(String);
  const notes = formData.getAll("itemNotes").map(String);
  const regions = formData.getAll("itemRegion").map(String) as Region[];

  const raw = urls
    .map((url, i) => ({
      url: url.trim(),
      notes: notes[i] ?? "",
      region: regions[i],
    }))
    .filter((item) => item.url || item.notes.trim());

  if (raw.length === 0) throw new Error("Add at least one news item");
  if (raw.some((item) => !REGIONS.includes(item.region))) {
    throw new Error("Unknown region on a news item");
  }

  return draftReportItems(raw);
}

export type SourceHeadlines = {
  name: string;
  defaultRegion: Region;
  headlines: Headline[];
  /** The fetch itself failed (site unreachable, blocked, timed out, ...). */
  failed: boolean;
};

/**
 * The full source list — the eleven built into the app plus whatever an
 * operator has added — for the console to render its quick-links and
 * "sources to fetch" picker from. Read-only; adding and removing go through
 * `addReportSource` / `deleteReportSource` below.
 */
export async function listSources(): Promise<CombinedSource[]> {
  await assertReportsAccess();
  return listCombinedSources();
}

/**
 * Today's candidate headlines, for the "fetch today's headlines" checklist.
 *
 * `sourceUrls`, when given, restricts the fetch to just those sources —
 * "fetch only Channel8" is the same call as "fetch all eleven", just with a
 * shorter list. Omitted or empty means every source, built-in and custom.
 *
 * Sources are checked in parallel and independently of one another —
 * `Promise.allSettled`, not `Promise.all` — because one outlet being down or
 * redesigned should not blank the others; it just comes back `failed` and
 * the analyst tries again later or skips it for today.
 */
export async function fetchAllSourceHeadlines(
  sourceUrls?: string[],
): Promise<SourceHeadlines[]> {
  await assertReportsAccess();
  await applyRuleWords(); // the sort reads the edited off-topic list

  const all = await listCombinedSources();
  const wanted =
    sourceUrls && sourceUrls.length > 0
      ? all.filter((source) => sourceUrls.includes(source.url))
      : all;

  const results = await Promise.allSettled(
    wanted.map((source) => fetchHeadlines(source.url)),
  );

  return wanted.map((source, i) => {
    const result = results[i];
    const headlines = result.status === "fulfilled" ? result.value : [];
    return {
      name: source.name,
      defaultRegion: source.defaultRegion,
      headlines,
      failed: result.status === "rejected" || headlines.length === 0,
    };
  });
}

/** Adds a source an operator wants checked alongside the built-in eleven. */
export async function addReportSource(formData: FormData) {
  await assertReportsAccess();

  const name = String(formData.get("name") ?? "").trim();
  const rawUrl = String(formData.get("url") ?? "").trim();
  const defaultRegion = String(formData.get("defaultRegion") ?? "");

  if (!name) throw new Error("A source needs a name");
  if (!REGIONS.includes(defaultRegion as Region)) {
    throw new Error("Unknown default region");
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`"${rawUrl}" is not a valid URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("A source must be an http or https URL");
  }

  await prisma.reportSource.create({
    data: { name, url: url.toString(), defaultRegion },
  });

  revalidatePath("/[locale]/admin/sources", "page");
}

export async function deleteReportSource(formData: FormData) {
  await assertReportsAccess();
  const id = String(formData.get("id") ?? "");
  if (!id) throw new Error("Missing source id");

  await prisma.reportSource.delete({ where: { id } });
  revalidatePath("/[locale]/admin/sources", "page");
}

/** One headline the analyst checked in the "fetch today's headlines" list. */
type HeadlineSelection = { title: string; url: string; region: Region };

/**
 * Turns checked headlines straight into report-ready items, with no
 * `ANTHROPIC_API_KEY` involved at all.
 *
 * `generateReportDraft` above is the polished path: Claude reads the source
 * and writes a bulletin-register paragraph. This is the plain one — the
 * article's own text, lightly cleaned and trimmed to a paragraph — for a
 * deployment with no key configured, or an operator who would rather not pay
 * per generation. Either way the result lands in the same review panel and
 * is edited and approved the same way before `saveReport` ever sees it.
 */
export async function pullHeadlineItems(
  selections: HeadlineSelection[],
): Promise<ReportNewsItem[]> {
  await assertReportsAccess();

  if (selections.length === 0) throw new Error("Nothing selected");
  if (selections.some((s) => !REGIONS.includes(s.region))) {
    throw new Error("Unknown region on a selected headline");
  }

  await Promise.all([applyLearned(), applyStoryModel()]);
  return Promise.all(
    selections.map(async (selection) => {
      const text = await fetchArticleText(selection.url);
      const body = text
        ? toParagraph(text)
        : "(Could not retrieve the article text — write a summary here.)";
      // Suggested filing read from the words themselves (no AI): section,
      // event type, severity, place and short summary. A place found in the
      // story decides the region; otherwise the source's default stands.
      const { region, ...filing } = autoFile(selection.title, text ? body : "");
      return {
        title: selection.title,
        body,
        url: selection.url,
        region: region ?? selection.region,
        ...filing,
      };
    }),
  );
}

/**
 * Cuts fetched article text down to a bulletin-length body.
 *
 * `fetchArticleText` already returns real paragraphs (`article-extract.ts`),
 * separated by blank lines — so this takes whole paragraphs from the top
 * rather than a raw character-count slice, which used to risk cutting a
 * paragraph in half regardless of where the sentence itself ended. Only
 * when even the first paragraph alone runs past the limit does it fall back
 * to trimming at the nearest sentence boundary inside that one paragraph.
 */
function toParagraph(text: string, maxLen = 900): string {
  const paragraphs = text.split(/\n\s*\n/).filter(Boolean);
  if (paragraphs.length === 0) return "";

  let result = "";
  for (const paragraph of paragraphs) {
    const next = result ? `${result}\n\n${paragraph}` : paragraph;
    if (next.length > maxLen) break;
    result = next;
  }

  if (result) return result;

  // Even the first paragraph alone exceeds maxLen — trim just that one.
  const slice = paragraphs[0].slice(0, maxLen);
  const lastBreak = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? "),
  );
  return lastBreak > maxLen * 0.4
    ? slice.slice(0, lastBreak + 1)
    : slice.trimEnd() + "…";
}

/**
 * The day a report covers, with the time of day discarded.
 *
 * `<input type="date">` already yields UTC midnight, but an omitted field falls
 * back to `new Date()` and would carry the hour it happened to be saved. Two
 * saves of the same day would then differ by minutes and read as two different
 * days — which is precisely what the unique constraint on `date` cannot see.
 * Normalising here is what makes "one report per day" a fact the database can
 * enforce rather than a convention.
 */
function startOfUtcDay(value: Date): Date {
  const day = new Date(value);
  day.setUTCHours(0, 0, 0, 0);
  return day;
}

function readMeta(formData: FormData) {
  const dateValue = String(formData.get("date") ?? "");
  const date = startOfUtcDay(dateValue ? new Date(dateValue) : new Date());
  const kurdistanThreat = String(
    formData.get("kurdistanThreat") ?? "MODERATE",
  ) as ThreatLevel;
  const iraqThreat = String(formData.get("iraqThreat") ?? "HIGH") as ThreatLevel;
  const politicalKurdistan = String(
    formData.get("politicalKurdistan") ?? "",
  ).trim();
  const politicalIraq = String(formData.get("politicalIraq") ?? "").trim();
  const weather = String(formData.get("weather") ?? "").trim();
  const executiveSummary = String(
    formData.get("executiveSummary") ?? "",
  ).trim();

  if (Number.isNaN(date.getTime())) throw new Error("Invalid date");
  if (!THREAT_LEVELS.includes(kurdistanThreat)) {
    throw new Error("Unknown Kurdistan threat level");
  }
  if (!THREAT_LEVELS.includes(iraqThreat)) {
    throw new Error("Unknown Iraq threat level");
  }

  return {
    date,
    kurdistanThreat,
    iraqThreat,
    politicalKurdistan: politicalKurdistan || null,
    politicalIraq: politicalIraq || null,
    weather: weather || null,
    executiveSummary: executiveSummary || null,
  };
}

/**
 * The governorate risk matrix, submitted as three parallel arrays in the
 * fixed `GOVERNORATES` order rather than one field per governorate — the
 * console renders every row every time, so position alone identifies which
 * governorate a value belongs to and there is nothing to key-match.
 */
function readGovernorateMatrix(formData: FormData) {
  const risks = formData.getAll("govRisk").map(String);
  const trends = formData.getAll("govTrend").map(String);
  const drivers = formData.getAll("govDriver").map(String);

  // Absent entirely on a report saved before this matrix existed, or a
  // console build that predates it — not an error, just nothing to store.
  if (risks.length === 0) return undefined;

  if (risks.length !== GOVERNORATES.length) {
    throw new Error("The governorate risk matrix is missing rows");
  }

  return GOVERNORATES.map(({ key }, i) => {
    const risk = risks[i] as ThreatLevel;
    const trend = trends[i] as RiskTrend;
    if (!THREAT_LEVELS.includes(risk)) {
      throw new Error(`Unknown risk level for ${key}`);
    }
    if (!RISK_TRENDS.includes(trend)) {
      throw new Error(`Unknown trend for ${key}`);
    }
    return {
      governorate: key as GovernorateKey,
      risk,
      trend,
      driver: (drivers[i] ?? "").trim(),
    };
  });
}

/**
 * A source link, or nothing at all.
 *
 * Held in the report's JSON as the item's provenance, so the only two useful
 * forms are an ordinary web address and an honest absence. `javascript:` is
 * neither, and the day this stops being plain text and becomes an anchor is the
 * day that would matter — cheaper to refuse it on the way in than to remember
 * on the way out.
 */
/**
 * An item's place list from its JSON field: each entry a known governorate (or
 * none), an optional town, and an optional pin that must lie inside Iraq.
 * At most six places — a story naming more is a roundup, not an event.
 */
function readPlaces(raw: string | undefined, index: number): EventPlace[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Item ${index + 1} has an unreadable place list`);
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.slice(0, 6).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const e = entry as Record<string, unknown>;
    const governorate = typeof e.governorate === "string" ? e.governorate : "";
    if (governorate && !GOVERNORATES.some((g) => g.key === governorate)) {
      throw new Error(`Item ${index + 1} has an unknown governorate`);
    }
    const area = typeof e.area === "string" ? e.area.trim().slice(0, 120) : "";
    const hasPin = typeof e.latitude === "number" && typeof e.longitude === "number";
    if (hasPin && !inIraq(e.latitude as number, e.longitude as number)) {
      throw new Error(`Item ${index + 1} has a map pin outside Iraq`);
    }
    if (!governorate && !hasPin && !area) return [];
    return [
      {
        governorate: (governorate || null) as GovernorateKey | null,
        area: area || null,
        latitude: hasPin ? (e.latitude as number) : null,
        longitude: hasPin ? (e.longitude as number) : null,
      },
    ];
  });
}

/** Which details were entered by hand: only known field names are kept. */
function readManual(raw: string | undefined): ManualField[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? [...new Set(parsed.filter((f): f is ManualField => MANUAL_FIELDS.includes(f as ManualField)))]
      : [];
  } catch {
    return [];
  }
}

/**
 * An event's exact map pin, or none. Both coordinates or neither: a lone
 * latitude is a half-typed pin, not a location. A pin outside Iraq is refused
 * rather than drawn off the edge of every event map.
 */
function readPin(
  rawLat: string | undefined,
  rawLng: string | undefined,
  index: number,
): { latitude: number | null; longitude: number | null } {
  const latText = (rawLat ?? "").trim();
  const lngText = (rawLng ?? "").trim();
  if (!latText && !lngText) return { latitude: null, longitude: null };

  const latitude = Number(latText);
  const longitude = Number(lngText);
  if (!latText || !lngText || !inIraq(latitude, longitude)) {
    throw new Error(`Item ${index + 1} has a map pin outside Iraq`);
  }
  return { latitude, longitude };
}

function readSourceUrl(value: string | undefined, index: number): string | null {
  const raw = (value ?? "").trim();
  if (!raw) return null;

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(`Item ${index + 1}: "${raw}" is not a valid URL`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Item ${index + 1}: a source must be an http or https URL`);
  }

  return parsed.toString();
}

/**
 * What `saveReport` tells the console. A returned value rather than a thrown
 * error, because a server action's error message does not survive to the
 * browser in production — "this day already has a report" has to arrive as
 * data to be shown as anything more specific than "Save failed".
 */
export type SaveReportResult = { status: "saved" } | { status: "missing" } | { status: "futureDate" };

/**
 * Persists a report the admin has reviewed and approved.
 *
 * A day may have any number of reports: a save without `reportId` adds a new
 * one. `reportId` (the console's "Edit") saves over that report only; if it
 * was deleted in the meantime, `missing` comes back and nothing is written.
 */
export async function saveReport(formData: FormData): Promise<SaveReportResult> {
  const operatorId = await assertReportsAccess();
  const meta = readMeta(formData);
  const editingId = String(formData.get("reportId") ?? "").trim() || null;
  // A report may not be dated after today (Baghdad): it would sit on top of
  // every list as "the latest" until its day came.
  if (isFutureReportDay(meta.date.toISOString())) return { status: "futureDate" };

  const titles = formData.getAll("finalTitle").map(String);
  const bodies = formData.getAll("finalBody").map(String);
  const urls = formData.getAll("finalUrl").map(String);
  const regions = formData.getAll("finalRegion").map(String);
  // Parallel to the four above, one entry per item, "" for "not set".
  const categories = formData.getAll("finalCategory").map(String);
  const classifications = formData.getAll("finalClassification").map(String);
  const severities = formData.getAll("finalSeverity").map(String);
  const summaries = formData.getAll("finalSummary").map(String);
  const governorates = formData.getAll("finalGovernorate").map(String);
  const districts = formData.getAll("finalDistrict").map(String);
  const areas = formData.getAll("finalArea").map(String);
  const lats = formData.getAll("finalLat").map(String);
  const lngs = formData.getAll("finalLng").map(String);
  // One JSON list per item: every place it names, and which details were
  // entered by hand.
  const placeLists = formData.getAll("finalPlaces").map(String);
  const manualLists = formData.getAll("finalManual").map(String);

  if (titles.length === 0) throw new Error("Nothing to save");

  /*
   * `content` is a `Json` column, so the database will accept any shape at all
   * and whatever lands here is exactly what the bulletin renders later.
   * `generateReportDraft` already checks regions on the way *out* to Claude;
   * this is the path that actually persists, so it cannot be the looser of the
   * two — which it was, casting straight to `Region[]` and asking nothing.
   */
  const items: ReportNewsItem[] = titles.map((rawTitle, i) => {
    const title = rawTitle.trim();
    const body = (bodies[i] ?? "").trim();
    const region = regions[i];

    if (!title || !body) {
      throw new Error(`Item ${i + 1} needs both a title and a body`);
    }
    if (!REGIONS.includes(region as Region)) {
      throw new Error(
        `Item ${i + 1} has an unknown region "${region ?? ""}"`,
      );
    }

    // Every new item is filed under one of the report's five sections; the
    // console will not send a save without one.
    const category = categories[i] ?? "";
    if (!REPORT_CATEGORIES.includes(category as ReportCategory)) {
      throw new Error(`Item ${i + 1} needs a category`);
    }

    const classification = (classifications[i] ?? "").trim();
    if (
      classification &&
      !EVENT_CLASSIFICATIONS.includes(classification as EventClassification)
    ) {
      throw new Error(`Item ${i + 1} has an unknown event type`);
    }

    const severity = (severities[i] ?? "").trim();
    if (severity && !EVENT_SEVERITIES.includes(severity as EventSeverity)) {
      throw new Error(`Item ${i + 1} has an unknown severity`);
    }

    const governorate = (governorates[i] ?? "").trim();
    if (governorate && !GOVERNORATES.some((g) => g.key === governorate)) {
      throw new Error(`Item ${i + 1} has an unknown governorate`);
    }

    return {
      title,
      body,
      url: readSourceUrl(urls[i], i),
      region: region as Region,
      category: category as ReportCategory,
      classification: (classification || null) as EventClassification | null,
      severity: (severity || null) as EventSeverity | null,
      shortSummary: (summaries[i] ?? "").trim() || null,
      governorate: (governorate || null) as GovernorateKey | null,
      district: (districts[i] ?? "").trim() || null,
      area: (areas[i] ?? "").trim() || null,
      ...readPin(lats[i], lngs[i], i),
      places: readPlaces(placeLists[i], i),
      manual: readManual(manualLists[i]),
    };
  }).map((item) => {
    // The single-place fields always mirror the first place, so readers that
    // only want one (filters, the brief's charts) see the same answer.
    const first = item.places[0];
    return first
      ? { ...item, governorate: first.governorate, area: first.area ?? item.area, latitude: first.latitude, longitude: first.longitude }
      : item;
  });

  // Only the governorate matrix is stored in `content` now; the items are the
  // report's `ReportEvent` rows, written below.
  // Plus the review editor's formatted copies (bold, italic…), kept only for
  // the editor; `storableRich` drops any that no longer match the plain text.
  const bodyHtmls = formData.getAll("finalBodyHtml").map(String);
  const summaryHtml = storableRich(meta.executiveSummary ?? "", String(formData.get("executiveSummaryHtml") ?? ""));
  const richBodies = items.map((item, i) => storableRich(item.body, bodyHtmls[i]));
  // The report editor's layout: the preset version it was made with, its own
  // cover title, photo and logo, added elements, hidden matrix rows and the
  // section each story was moved to. A report saved without one keeps the
  // kind's default preset at today's version.
  const layout = await readLayout(formData.get("layout"));
  const content = {
    governorates: readGovernorateMatrix(formData),
    ...(summaryHtml || richBodies.some(Boolean) ? { rich: { summary: summaryHtml, bodies: richBodies } } : {}),
    layout: JSON.parse(JSON.stringify(layout)) as Prisma.InputJsonValue,
  };

  if (editingId) {
    const existing = await prisma.dailyReport.findUnique({ where: { id: editingId }, select: { id: true } });
    if (!existing) return { status: "missing" };
  }

  /*
   * A new report, or the one being edited (`reportId`).
   *
   * Authorship is set only on create: a corrected report is still the one that
   * analyst filed, and `updatedAt` already records that it was touched again.
   *
   * The report and its events are written in one transaction: the console
   * edits a report as one document, so its events are replaced whole, and a
   * failure part-way leaves the previous version intact rather than a report
   * with half its events.
   */
  await prisma.$transaction(async (tx) => {
    const report = editingId
      ? await tx.dailyReport.update({ where: { id: editingId }, data: { ...meta, content }, select: { id: true } })
      : await tx.dailyReport.create({ data: { ...meta, content, createdById: operatorId }, select: { id: true } });
    await tx.reportEvent.deleteMany({ where: { reportId: report.id } });
    await tx.reportEvent.createMany({
      data: items.map((item, position) => ({
        reportId: report.id,
        position,
        occurredOn: meta.date,
        title: item.title,
        body: item.body,
        shortSummary: item.shortSummary ?? null,
        category: item.category ?? null,
        classification: item.classification ?? null,
        severity: item.severity ?? null,
        region: item.region,
        governorate: item.governorate ?? null,
        district: item.district ?? null,
        area: item.area ?? null,
        latitude: item.latitude ?? null,
        longitude: item.longitude ?? null,
        places: item.places,
        manualFields: item.manual,
        sourceUrl: item.url,
      })),
    });
  });

  // Learn from the analyst's corrections (`learn.ts`); a failure here never undoes the save.
  await learnFromItems(items).catch((error) => console.error("Could not learn from the saved report", error));
  // Harekar's own model is retrained from the saved stories at most once a day.
  await retrainIfStale().catch((error) => console.error("Could not retrain the story model", error));
  revalidateReports();
  return { status: "saved" };
}

export async function deleteReport(formData: FormData) {
  await assertReportsAccess();
  const id = String(formData.get("id") ?? "");
  if (!id) throw new Error("Missing report id");

  await prisma.dailyReport.delete({ where: { id } });
  revalidateReports();
}

/** A simple, deliberately permissive check — real validation is the mail
 * server rejecting the send; this just catches typos before spending a
 * PDF render on them. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type SendReportEmailState = {
  status: "idle" | "error" | "success";
  /** A key under `admin.reports`, not a sentence — see `OperatorFormState`
   * in `accounts/actions.ts` for why the console does it this way. */
  messageKey?: string;
  email?: string;
  note?: string;
};

/**
 * Emails a saved Daily Security Report to a client, as the same branded PDF
 * the console's own "Download PDF" link produces — one render function, two
 * ways to get the result, rather than a second copy of the layout.
 */
export async function sendReportEmail(
  _prevState: SendReportEmailState,
  formData: FormData,
): Promise<SendReportEmailState> {
  try {
    await assertReportsAccess();
  } catch {
    return { status: "error", messageKey: "emailNotAuthorised" };
  }

  const id = String(formData.get("id") ?? "");
  const email = String(formData.get("email") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  // The form's version picker; "0" is the version without source links.
  const withSources = formData.get("sources") !== "0";

  if (!id) throw new Error("Missing report id");
  if (!EMAIL_PATTERN.test(email)) {
    return { status: "error", messageKey: "emailInvalid", email, note };
  }

  let rendered: Awaited<ReturnType<typeof renderSavedReportPdf>>;
  try {
    rendered = await renderSavedReportPdf(id, { withSources });
  } catch (error) {
    console.error("Failed to render report PDF for email", error);
    return { status: "error", messageKey: "emailFailed", email, note };
  }
  if (!rendered) {
    return { status: "error", messageKey: "emailReportGone" };
  }

  const sent = await sendMail({
    to: email,
    subject: `Harekar Group — Daily Security Report — ${rendered.dateLabel}`,
    text: [
      note || "Please find attached the Daily Security Report.",
      "",
      "— Harekar Group",
    ].join("\n"),
    attachment: {
      filename: rendered.filename,
      content: rendered.pdf,
      contentType: "application/pdf",
    },
  });

  if (!sent) {
    return { status: "error", messageKey: "emailFailed", email, note };
  }

  return { status: "success", messageKey: "emailSent", email };
}

/* ---- keyword fetching ------------------------------------------------------ */

export type NewsWatchlistSettings = {
  includeKeywords: string[];
  excludeKeywords: string[];
  /** Empty means every source. */
  sourceUrls: string[];
  searchArticles: boolean;
};

export type KeywordFetchResult = {
  groups: SourceHeadlines[];
  /** Headlines looked at across all sources, before keyword filtering. */
  scanned: number;
  /** Articles opened to search their text (only with `searchArticles`). */
  articlesSearched: number;
  /** True when more articles qualified than the per-fetch cap allows. */
  articleCapReached: boolean;
};

/** Articles opened per fetch at most: a "search inside" fetch must still finish. */
const ARTICLE_SEARCH_CAP = 120;
const ARTICLE_SEARCH_PARALLEL = 8;

function cleanList(values: FormDataEntryValue[]): string[] {
  return cleanKeywords(values.map(String)).slice(0, 200);
}

/** Saves the shared keyword-fetching setup (keywords, sources, deep search). */
export async function saveNewsWatchlist(formData: FormData): Promise<NewsWatchlistSettings> {
  const operatorId = await assertReportsAccess();
  const all = await listCombinedSources();
  const known = new Set(all.map((source) => source.url));

  const settings: NewsWatchlistSettings = {
    includeKeywords: cleanList(formData.getAll("include")),
    excludeKeywords: cleanList(formData.getAll("exclude")),
    sourceUrls: formData
      .getAll("source")
      .map(String)
      .filter((url) => known.has(url)),
    searchArticles: formData.get("searchArticles") === "1",
  };
  // Every source selected is stored as "all", so a source added later is
  // fetched too instead of being silently left out of a saved full list.
  const stored = settings.sourceUrls.length === all.length ? [] : settings.sourceUrls;

  await prisma.newsWatchlist.upsert({
    where: { id: "default" },
    create: { id: "default", ...settings, sourceUrls: stored, updatedById: operatorId },
    update: { ...settings, sourceUrls: stored, updatedById: operatorId },
  });
  revalidatePath("/[locale]/admin/sources", "page");
  return settings;
}

/**
 * Fetches headlines from the chosen sources and keeps only the ones that
 * match the keywords — the Sources station's "keyword fetching".
 *
 * A headline is kept when its title contains an include keyword and no
 * exclude keyword. With `searchArticles`, a headline whose title does not
 * match has its article opened and searched as well (capped per fetch, a
 * few at a time, so a fetch still finishes). With no include keywords, every
 * headline is kept apart from the excluded ones.
 *
 * Takes the settings on screen rather than the saved ones, so an operator
 * can try a keyword before saving it for everyone.
 */
export async function fetchKeywordHeadlines(
  settings: NewsWatchlistSettings,
): Promise<KeywordFetchResult> {
  await assertReportsAccess();
  await applyRuleWords(); // the sort reads the edited off-topic list
  const include = cleanKeywords(settings.includeKeywords);
  const exclude = cleanKeywords(settings.excludeKeywords);

  const all = await listCombinedSources();
  const wanted =
    settings.sourceUrls.length > 0 ? all.filter((source) => settings.sourceUrls.includes(source.url)) : all;

  const fetched = await Promise.allSettled(wanted.map((source) => fetchHeadlines(source.url)));

  let scanned = 0;
  // Headlines whose title did not match, waiting for an article search.
  const pending: { group: number; headline: Headline }[] = [];
  const groups: SourceHeadlines[] = wanted.map((source, i) => {
    const result = fetched[i];
    const headlines = result.status === "fulfilled" ? result.value : [];
    scanned += headlines.length;
    const kept: Headline[] = [];
    for (const headline of headlines) {
      const { matched, excluded } = matchKeywords(headline.title, include, exclude);
      if (excluded) continue;
      if (include.length === 0 || matched.length > 0) {
        kept.push({ ...headline, matched, matchedIn: "title" });
      } else if (settings.searchArticles) {
        pending.push({ group: i, headline });
      }
    }
    return {
      name: source.name,
      defaultRegion: source.defaultRegion,
      headlines: kept,
      failed: result.status === "rejected" || headlines.length === 0,
    };
  });

  const toSearch = pending.slice(0, ARTICLE_SEARCH_CAP);
  for (let start = 0; start < toSearch.length; start += ARTICLE_SEARCH_PARALLEL) {
    const batch = toSearch.slice(start, start + ARTICLE_SEARCH_PARALLEL);
    const texts = await Promise.all(batch.map(({ headline }) => fetchArticleText(headline.url)));
    batch.forEach(({ group, headline }, j) => {
      const { matched, excluded } = matchKeywords(`${headline.title}\n${texts[j]}`, include, exclude);
      if (!excluded && matched.length > 0) {
        groups[group].headlines.push({ ...headline, matched, matchedIn: "article" });
      }
    });
  }

  return {
    groups,
    scanned,
    articlesSearched: toSearch.length,
    articleCapReached: pending.length > ARTICLE_SEARCH_CAP,
  };
}

/* ---- clean saved stories --------------------------------------------------- */

/**
 * Cleans the stories saved in the last `days` days (see
 * `clean-saved-events.ts`): ticker lines, site boilerplate and time stamps
 * out, places and tags read again except those entered by hand. Returns how
 * many stories changed.
 */
export async function cleanSavedStories(days = 60): Promise<{ checked: number; changed: number }> {
  await assertReportsAccess();
  const since = new Date(Date.now() - days * 86_400_000);
  const events = await prisma.reportEvent.findMany({
    where: { occurredOn: { gte: since } },
    select: {
      id: true, title: true, body: true, shortSummary: true, manualFields: true,
      classification: true, category: true, severity: true, region: true,
      governorate: true, area: true, latitude: true, longitude: true, places: true,
    },
  });
  await applyLearned();
  const repeated = repeatedLines(events);
  let changed = 0;
  for (const event of events) {
    const next = cleanEvent(event, repeated);
    const differs = (Object.keys(next) as (keyof typeof next)[]).some(
      (key) => JSON.stringify(next[key] ?? null) !== JSON.stringify((event as Record<string, unknown>)[key] ?? null),
    );
    if (!differs) continue;
    await prisma.reportEvent.update({
      where: { id: event.id },
      data: { ...next, places: next.places === undefined ? undefined : (next.places as Prisma.InputJsonValue) },
    });
    changed += 1;
  }
  revalidateReports();
  return { checked: events.length, changed };
}
