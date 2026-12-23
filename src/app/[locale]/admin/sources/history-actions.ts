"use server";

import { revalidatePath } from "next/cache";
import { storableRich } from "@/lib/rich-text";
import type { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { firstSentences } from "@/lib/auto-file";
import { REPORT_WITH_EVENTS, reportContentOf } from "@/lib/report-load";
import { REGIONS, THREAT_LEVELS, type ConsoleReport, type Region, type ReportNewsItem, type ThreatLevel } from "@/lib/report-shape";

/**
 * History: opening a saved Daily report for editing, and the Short Summaries
 * kept as reports of their own — made from a Daily report, edited, deleted.
 * Same operators as the rest of the Sources station.
 */
async function assertReportsAccess(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true, canManageReports: true },
  });
  if (!user?.isAdmin && !user?.canManageReports) throw new Error("Not authorised");
  return session.user.id;
}

function refresh() {
  revalidatePath("/[locale]/admin/sources", "page");
  revalidatePath("/[locale]/portal/reports", "page");
}

/** One saved Daily report in the console's shape, for "Edit". */
export async function loadConsoleReport(id: string): Promise<ConsoleReport | null> {
  await assertReportsAccess();
  const report = await prisma.dailyReport.findUnique({
    where: { id },
    include: { createdBy: { select: { name: true, email: true } }, ...REPORT_WITH_EVENTS },
  });
  if (!report) return null;
  // The formatted copies saved by the review editor (see `lib/rich-text.ts`).
  const rich = ((report.content ?? {}) as { rich?: { summary?: unknown; bodies?: unknown } }).rich ?? {};
  const bodies = Array.isArray(rich.bodies) ? rich.bodies : [];
  const content = reportContentOf(report);
  return {
    id: report.id,
    date: report.date.toISOString(),
    kurdistanThreat: report.kurdistanThreat,
    iraqThreat: report.iraqThreat,
    politicalKurdistan: report.politicalKurdistan,
    politicalIraq: report.politicalIraq,
    weather: report.weather,
    executiveSummary: report.executiveSummary,
    executiveSummaryHtml: typeof rich.summary === "string" ? storableRich(report.executiveSummary ?? "", rich.summary) : null,
    content: {
      ...content,
      items: content.items.map((item, i) => ({
        ...item,
        bodyHtml: typeof bodies[i] === "string" ? storableRich(item.body, bodies[i] as string) : null,
      })),
    },
    layout: ((report.content ?? {}) as { layout?: unknown }).layout ?? null,
    createdAt: report.createdAt.toISOString(),
    updatedAt: report.updatedAt.toISOString(),
    createdByName: report.createdBy?.name ?? report.createdBy?.email ?? null,
  };
}

/** Makes Short Summaries from a saved Daily report: one bullet per story, its short summary. */
export async function createShortSummary(reportId: string, clientId: string | null): Promise<{ id: string } | null> {
  const userId = await assertReportsAccess();
  const report = await prisma.dailyReport.findUnique({ where: { id: reportId }, include: REPORT_WITH_EVENTS });
  if (!report) return null;
  const items: ReportNewsItem[] = reportContentOf(report).items.map((item) => ({
    ...item,
    shortSummary: item.shortSummary?.trim() || firstSentences(item.body) || item.title,
  }));
  const client = clientId ? await prisma.reportClient.findUnique({ where: { id: clientId }, select: { id: true } }) : null;
  const row = await prisma.shortSummary.create({
    data: {
      date: report.date,
      sourceReportId: report.id,
      clientId: client?.id ?? null,
      kurdistanThreat: report.kurdistanThreat,
      iraqThreat: report.iraqThreat,
      items: items as unknown as Prisma.InputJsonValue,
      createdById: userId,
    },
  });
  refresh();
  return { id: row.id };
}

export type ShortSummaryEdit = {
  id: string;
  date: string;
  clientId: string | null;
  kurdistanThreat: ThreatLevel;
  iraqThreat: ThreatLevel;
  bullets: { key: string; region: Region; text: string }[];
};

/** A saved Short Summaries report, for its editor. */
export async function loadShortSummary(id: string): Promise<ShortSummaryEdit | null> {
  await assertReportsAccess();
  const row = await prisma.shortSummary.findUnique({ where: { id } });
  if (!row) return null;
  const items = (Array.isArray(row.items) ? row.items : []) as unknown as ReportNewsItem[];
  return {
    id: row.id,
    date: row.date.toISOString().slice(0, 10),
    clientId: row.clientId,
    kurdistanThreat: row.kurdistanThreat,
    iraqThreat: row.iraqThreat,
    bullets: items.map((item, i) => ({ key: String(i), region: item.region, text: item.shortSummary || item.title })),
  };
}

/**
 * Saves the editor: bullets kept (by `key`, the item's old position) keep
 * their places and tags with the new text; new ones (no matching key) are
 * plain bullets under their region.
 */
export async function saveShortSummary(edit: ShortSummaryEdit): Promise<{ status: "ok" } | { status: "error" }> {
  await assertReportsAccess();
  const row = await prisma.shortSummary.findUnique({ where: { id: edit.id } });
  if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(edit.date)) return { status: "error" };
  const old = (Array.isArray(row.items) ? row.items : []) as unknown as ReportNewsItem[];
  const items: ReportNewsItem[] = edit.bullets
    .map((b) => ({ ...b, text: b.text.trim().slice(0, 2000) }))
    .filter((b) => b.text && REGIONS.includes(b.region))
    .map((b) => {
      const before = /^\d+$/.test(b.key) ? old[Number(b.key)] : undefined;
      return before
        ? { ...before, region: b.region, shortSummary: b.text }
        : { title: b.text, body: b.text, shortSummary: b.text, url: null, region: b.region };
    });
  const level = (v: string, fallback: ThreatLevel) => ((THREAT_LEVELS as readonly string[]).includes(v) ? (v as ThreatLevel) : fallback);
  const client = edit.clientId ? await prisma.reportClient.findUnique({ where: { id: edit.clientId }, select: { id: true } }) : null;
  await prisma.shortSummary.update({
    where: { id: edit.id },
    data: {
      date: new Date(`${edit.date}T00:00:00Z`),
      clientId: client?.id ?? null,
      kurdistanThreat: level(edit.kurdistanThreat, row.kurdistanThreat),
      iraqThreat: level(edit.iraqThreat, row.iraqThreat),
      items: items as unknown as Prisma.InputJsonValue,
    },
  });
  refresh();
  return { status: "ok" };
}

export async function deleteShortSummary(id: string): Promise<void> {
  await assertReportsAccess();
  await prisma.shortSummary.delete({ where: { id } }).catch(() => undefined);
  refresh();
}
