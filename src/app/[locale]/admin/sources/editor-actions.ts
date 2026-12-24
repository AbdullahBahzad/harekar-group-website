"use server";

import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isReportKind, isPeriodKind, resolveDesign, DESIGN_BASES, type DesignBase, type ReportKind } from "@/lib/report-design";
import { resolveDraft, type ReportDraft } from "@/lib/report-draft";
import {
  defaultDesignFor,
  deletePreset,
  duplicatePreset,
  listPresets,
  newPreset,
  renamePreset,
  saveAsNewPreset,
  savePresetDesign,
  setDefaultPreset,
  type PresetSummary,
} from "@/lib/report-presets";
import { periodFor, isDay, type Period } from "@/lib/report-periods";
import { buildPeriodDraft, renderDraftPdf, storedPeriodDraft } from "@/lib/pdf/render-draft";

/**
 * The report editor's server side (client brief, 22 Dec 2026): the Final
 * report view (the real PDF of the unsaved draft), design presets, pictures,
 * and period reports. Reports operators may use all of it except changing
 * presets, which only full admins may do; they can still pick one.
 */

async function operator(): Promise<{ id: string; isAdmin: boolean }> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, isAdmin: true, canManageReports: true },
  });
  if (!user?.isAdmin && !user?.canManageReports) throw new Error("Not authorised");
  return { id: user.id, isAdmin: user.isAdmin };
}

async function admin(): Promise<{ id: string }> {
  const user = await operator();
  if (!user.isAdmin) throw new Error("Only full admins can change designs");
  return user;
}

/* ---- Final report ------------------------------------------------------------ */

export type RenderDraftResult = { status: "ok"; pdf: string } | { status: "error" };

/** The draft as its PDF (base64), with the design being edited when one is given. */
export async function renderDraft(rawDraft: unknown, withSources: boolean, rawDesign?: unknown): Promise<RenderDraftResult> {
  await operator();
  const draft = resolveDraft(rawDraft);
  if (!draft) return { status: "error" };
  try {
    const design = rawDesign ? resolveDesign(rawDesign, draft.kind) : null;
    const pdf = await renderDraftPdf(draft, { withSources, design });
    return { status: "ok", pdf: pdf.toString("base64") };
  } catch (error) {
    console.error("Could not render the report draft", error);
    return { status: "error" };
  }
}

/* ---- presets ---------------------------------------------------------------- */

export type PresetList = { presets: PresetSummary[]; canEdit: boolean };

export async function loadPresets(kind: string): Promise<PresetList> {
  const user = await operator();
  if (!isReportKind(kind)) return { presets: [], canEdit: false };
  return { presets: await listPresets(kind), canEdit: user.isAdmin };
}

/** The default design of a kind, for a new report. */
export async function loadDefaultDesign(kind: string) {
  await operator();
  if (!isReportKind(kind)) return null;
  return defaultDesignFor(kind);
}

export type PresetResult = { status: "ok"; preset: PresetSummary | null; presets: PresetSummary[] } | { status: "error"; reason: "name" | "default" | "last" | "missing" | "failed" };

const cleanName = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 80) : "");

async function after(kind: ReportKind, preset: PresetSummary | null): Promise<PresetResult> {
  revalidatePath("/[locale]/admin/sources", "page");
  return { status: "ok", preset, presets: await listPresets(kind) };
}

export async function presetAction(
  action: "save" | "saveAs" | "setDefault" | "rename" | "delete" | "duplicate" | "new",
  input: { kind: string; id?: string; name?: string; design?: unknown; toKind?: string; base?: string },
): Promise<PresetResult> {
  const user = await admin();
  if (!isReportKind(input.kind)) return { status: "error", reason: "failed" };
  const kind = input.kind;
  const name = cleanName(input.name);
  try {
    switch (action) {
      case "save": {
        if (!input.id) return { status: "error", reason: "missing" };
        const preset = await savePresetDesign(input.id, resolveDesign(input.design, kind), user.id);
        return preset ? after(kind, preset) : { status: "error", reason: "missing" };
      }
      case "saveAs":
        if (!name) return { status: "error", reason: "name" };
        return after(kind, await saveAsNewPreset(kind, name, resolveDesign(input.design, kind), user.id));
      case "setDefault":
        return (await setDefaultPreset(input.id ?? "")) ? after(kind, null) : { status: "error", reason: "missing" };
      case "rename":
        if (!name) return { status: "error", reason: "name" };
        return (await renamePreset(input.id ?? "", name)) ? after(kind, null) : { status: "error", reason: "missing" };
      case "delete": {
        const result = await deletePreset(input.id ?? "");
        return result === "deleted" ? after(kind, null) : { status: "error", reason: result };
      }
      case "duplicate": {
        if (!name) return { status: "error", reason: "name" };
        const toKind = isReportKind(input.toKind) ? input.toKind : null;
        const preset = await duplicatePreset(input.id ?? "", name, toKind, user.id);
        return preset ? after(kind, preset) : { status: "error", reason: "missing" };
      }
      case "new": {
        if (!name) return { status: "error", reason: "name" };
        const start = (DESIGN_BASES as readonly string[]).includes(input.base ?? "") ? (input.base as DesignBase) : "default";
        return after(kind, await newPreset(kind, name, start, user.id));
      }
    }
  } catch (error) {
    console.error("Report preset change failed", error);
    return { status: "error", reason: "failed" };
  }
}

/* ---- pictures -------------------------------------------------------------- */

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/svg+xml"]);

export type ImageUploadResult = { status: "ok"; id: string; width: number; height: number } | { status: "error"; reason: "type" | "size" | "failed" };

/**
 * A picture for a report: JPG, PNG, WebP or SVG up to 10 MB. Stored as PNG
 * (pictures with transparency, SVG) or JPEG, at most 2400 px wide, which is
 * what the PDF renderer reads and is sharp enough for print.
 */
export async function uploadReportImage(formData: FormData): Promise<ImageUploadResult> {
  await operator();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { status: "error", reason: "failed" };
  if (!IMAGE_TYPES.has(file.type)) return { status: "error", reason: "type" };
  if (file.size > MAX_IMAGE_BYTES) return { status: "error", reason: "size" };
  try {
    const input = Buffer.from(await file.arrayBuffer());
    const image = sharp(input, { density: file.type === "image/svg+xml" ? 200 : undefined }).rotate();
    const meta = await image.metadata();
    const resized = image.resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true });
    const transparent = meta.hasAlpha || file.type === "image/svg+xml" || file.type === "image/png";
    const { data, info } = transparent
      ? await resized.png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true })
      : await resized.jpeg({ quality: 86 }).toBuffer({ resolveWithObject: true });
    const row = await prisma.reportImage.create({
      data: {
        name: file.name.slice(0, 200) || "image",
        data: new Uint8Array(data),
        type: transparent ? "image/png" : "image/jpeg",
        width: info.width,
        height: info.height,
      },
      select: { id: true },
    });
    return { status: "ok", id: row.id, width: info.width, height: info.height };
  } catch (error) {
    console.error("Could not store the report picture", error);
    return { status: "error", reason: "failed" };
  }
}

/* ---- period reports -------------------------------------------------------- */

function periodOf(kind: string, from: string, to: string): Period | null {
  if (!isReportKind(kind) || !isPeriodKind(kind) || !isDay(from) || !isDay(to)) return null;
  if (kind === "CUSTOM") return from <= to ? { kind, from, to } : null;
  const period = periodFor(kind, from);
  return period ? { ...period, kind } : null;
}

export type PeriodDraftResult = { status: "ok"; draft: ReportDraft; storedId: string | null } | { status: "error" };

/** The period report to edit: the published one, or one made now from the Daily reports. */
export async function loadPeriodDraft(kind: string, from: string, to: string, clientId: string | null): Promise<PeriodDraftResult> {
  await operator();
  const period = periodOf(kind, from, to);
  if (!period) return { status: "error" };
  const stored = await storedPeriodDraft(period, clientId);
  if (stored && (stored.draft.clientId ?? null) === (clientId ?? null)) return { status: "ok", draft: stored.draft, storedId: stored.id };
  const draft = await buildPeriodDraft(period, clientId);
  const { presetId, version } = await defaultDesignFor(period.kind);
  return { status: "ok", draft: { ...draft, layout: { ...draft.layout, presetId, presetVersion: version } }, storedId: null };
}

/** Publishes a period report (one per period and client): downloads, the portal and emails then print it. */
export async function savePeriodReport(rawDraft: unknown): Promise<{ status: "ok"; id: string } | { status: "error" }> {
  const user = await operator();
  const draft = resolveDraft(rawDraft);
  if (!draft || !isPeriodKind(draft.kind)) return { status: "error" };
  const period = periodOf(draft.kind, draft.from, draft.to);
  if (!period) return { status: "error" };
  const where = { kind: period.kind, from: new Date(`${period.from}T00:00:00Z`), to: new Date(`${period.to}T00:00:00Z`), clientId: draft.clientId };
  try {
    const existing = await prisma.periodReport.findFirst({ where, select: { id: true } });
    const content = JSON.parse(JSON.stringify({ ...draft, from: period.from, to: period.to }));
    const row = existing
      ? await prisma.periodReport.update({ where: { id: existing.id }, data: { content, updatedById: user.id }, select: { id: true } })
      : await prisma.periodReport.create({ data: { ...where, content, createdById: user.id, updatedById: user.id }, select: { id: true } });
    revalidatePath("/[locale]/admin/sources", "page");
    revalidatePath("/[locale]/portal/reports", "page");
    return { status: "ok", id: row.id };
  } catch (error) {
    console.error("Could not save the period report", error);
    return { status: "error" };
  }
}

/** Takes a published period report back: its period then prints from the Daily reports again. */
export async function deletePeriodReport(id: string): Promise<{ status: "ok" | "error" }> {
  await operator();
  try {
    await prisma.periodReport.delete({ where: { id } });
    revalidatePath("/[locale]/admin/sources", "page");
    return { status: "ok" };
  } catch {
    return { status: "error" };
  }
}
