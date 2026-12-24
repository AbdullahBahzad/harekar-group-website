import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { loadReportSettings } from "@/lib/report-settings-store";
import type { ReportSettings } from "@/lib/report-settings";
import {
  REPORT_KINDS,
  builtInPages,
  defaultDesign,
  isPeriodKind,
  resolveDesign,
  type DesignBase,
  type PresetDesign,
  type ReportKind,
  type ReportLayout,
} from "@/lib/report-design";

/**
 * Design presets (client brief, 22 Dec 2026, pages 3, 7 and 12).
 *
 * Each report kind has its own presets and one default. The first time a
 * kind is opened, "Harekar Classic" is made from today's Report settings, so
 * clients see no change on day one; the Daily kind also gets "Design A —
 * Command". Every save writes a new immutable version; a saved report keeps
 * the version it was made with. Server-only.
 */

export type PresetSummary = {
  id: string;
  kind: ReportKind;
  name: string;
  isDefault: boolean;
  version: number;
  updatedAt: string;
  design: PresetDesign;
};

const CLASSIC = "Harekar Classic";
const COMMAND = "Design A — Command";

/** Today's Report settings as a Classic design, so the first preset prints what clients already get. */
function classicFromSettings(kind: ReportKind, settings: ReportSettings): PresetDesign {
  const design = defaultDesign(kind, "classic");
  const emails = settings.contacts.emails.split("\n").map((line) => line.trim()).filter(Boolean);
  const withSettings: PresetDesign = {
    ...design,
    style: settings.style,
    harekarLogoId: settings.harekarLogoId,
    acronymsPrint: settings.acronymsPrint,
    emergency: { line: settings.contacts.emergency, email: (kind === "DAILY" ? emails.slice(0, 1) : emails).join("\n") },
  };
  if (!isPeriodKind(kind)) return withSettings;
  const assessment = kind === "CUSTOM" || kind === "YEARLY" || kind === "SIXMONTH";
  const allowed = new Set(builtInPages(kind, "classic"));
  const sections = (assessment ? settings.sections.assessment : settings.sections.standard).filter((s) => allowed.has(s.key));
  return {
    ...withSettings,
    pages: sections.map((s) => ({ key: s.key, show: s.show })),
    pageTitles: Object.fromEntries([...allowed].map((key) => [key, settings.titles[key as keyof ReportSettings["titles"]] ?? key])),
  };
}

function commandDesign(kind: ReportKind, settings: ReportSettings): PresetDesign {
  const classic = classicFromSettings(kind, settings);
  const design = defaultDesign(kind, "command");
  return {
    ...design,
    style: { ...settings.style, font: "Lato" },
    harekarLogoId: classic.harekarLogoId,
    emergency: classic.emergency,
    acronymsPrint: classic.acronymsPrint,
    coverTitle: kind === "DAILY" ? "Daily Security Report\nKurdistan Region & Iraq" : design.coverTitle,
  };
}

const json = (design: PresetDesign) => design as unknown as Prisma.InputJsonValue;

function toSummary(row: { id: string; kind: string; name: string; isDefault: boolean; version: number; updatedAt: Date; design: Prisma.JsonValue }): PresetSummary {
  const kind = row.kind as ReportKind;
  return {
    id: row.id,
    kind,
    name: row.name,
    isDefault: row.isDefault,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
    design: resolveDesign(row.design, kind),
  };
}

async function createPreset(kind: ReportKind, name: string, design: PresetDesign, isDefault: boolean, userId: string | null) {
  return prisma.reportPreset.create({
    data: {
      kind,
      name,
      isDefault,
      version: 1,
      design: json(design),
      createdById: userId,
      updatedById: userId,
      versions: { create: { version: 1, design: json(design) } },
    },
  });
}

/** Makes a kind's first presets if it has none yet. */
export async function ensurePresets(kind: ReportKind): Promise<void> {
  const count = await prisma.reportPreset.count({ where: { kind, deleted: false } });
  if (count > 0) return;
  const settings = await loadReportSettings();
  await createPreset(kind, CLASSIC, classicFromSettings(kind, settings), true, null);
  if (kind === "DAILY") await createPreset(kind, COMMAND, commandDesign(kind, settings), false, null);
}

export async function listPresets(kind: ReportKind): Promise<PresetSummary[]> {
  try {
    await ensurePresets(kind);
    const rows = await prisma.reportPreset.findMany({ where: { kind, deleted: false }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
    return rows.map(toSummary);
  } catch (error) {
    console.error("Report presets unavailable", error);
    return [];
  }
}

export async function listAllPresets(): Promise<Record<ReportKind, PresetSummary[]>> {
  const entries = await Promise.all(REPORT_KINDS.map(async (kind) => [kind, await listPresets(kind)] as const));
  return Object.fromEntries(entries) as Record<ReportKind, PresetSummary[]>;
}

/** A built-in Classic design from the settings, when the preset tables cannot be read. */
async function fallbackDesign(kind: ReportKind): Promise<PresetDesign> {
  return classicFromSettings(kind, await loadReportSettings());
}

/**
 * The design a report prints with: the exact preset version it was saved
 * with; else that preset's current design; else the kind's default.
 */
export async function designForLayout(
  kind: ReportKind,
  layout: Pick<ReportLayout, "presetId" | "presetVersion">,
): Promise<{ design: PresetDesign; presetId: string | null; version: number | null }> {
  try {
    if (layout.presetId && layout.presetVersion != null) {
      const version = await prisma.reportPresetVersion.findUnique({
        where: { presetId_version: { presetId: layout.presetId, version: layout.presetVersion } },
      });
      if (version) return { design: resolveDesign(version.design, kind), presetId: layout.presetId, version: layout.presetVersion };
    }
    if (layout.presetId) {
      const preset = await prisma.reportPreset.findUnique({ where: { id: layout.presetId } });
      if (preset && preset.kind === kind) return { design: resolveDesign(preset.design, kind), presetId: preset.id, version: preset.version };
    }
    return await defaultDesignFor(kind);
  } catch (error) {
    console.error("Report preset unreadable; printing the Classic design", error);
    return { design: await fallbackDesign(kind), presetId: null, version: null };
  }
}

export async function defaultDesignFor(kind: ReportKind): Promise<{ design: PresetDesign; presetId: string | null; version: number | null }> {
  try {
    await ensurePresets(kind);
    const preset = await prisma.reportPreset.findFirst({ where: { kind, isDefault: true, deleted: false } });
    if (preset) return { design: resolveDesign(preset.design, kind), presetId: preset.id, version: preset.version };
  } catch (error) {
    console.error("Default report preset unreadable", error);
  }
  return { design: await fallbackDesign(kind), presetId: null, version: null };
}

/* ---- changes (full admins only; the actions check) ------------------------------- */

export async function savePresetDesign(id: string, design: PresetDesign, userId: string): Promise<PresetSummary | null> {
  const row = await prisma.reportPreset.findUnique({ where: { id } });
  if (!row) return null;
  const clean = resolveDesign(design, row.kind as ReportKind);
  const version = row.version + 1;
  const updated = await prisma.$transaction(async (tx) => {
    await tx.reportPresetVersion.create({ data: { presetId: id, version, design: json(clean) } });
    return tx.reportPreset.update({ where: { id }, data: { design: json(clean), version, updatedById: userId } });
  });
  return toSummary(updated);
}

export async function saveAsNewPreset(kind: ReportKind, name: string, design: PresetDesign, userId: string): Promise<PresetSummary> {
  const row = await createPreset(kind, name, resolveDesign(design, kind), false, userId);
  return toSummary(row);
}

export async function setDefaultPreset(id: string): Promise<boolean> {
  const row = await prisma.reportPreset.findUnique({ where: { id }, select: { kind: true, deleted: true } });
  if (!row || row.deleted) return false;
  await prisma.$transaction([
    prisma.reportPreset.updateMany({ where: { kind: row.kind, isDefault: true }, data: { isDefault: false } }),
    prisma.reportPreset.update({ where: { id }, data: { isDefault: true } }),
  ]);
  return true;
}

export async function renamePreset(id: string, name: string): Promise<boolean> {
  const done = await prisma.reportPreset.updateMany({ where: { id }, data: { name } });
  return done.count > 0;
}

/**
 * Deletes a preset from the gallery. Deleting the default makes the most
 * recently changed other design of that kind the default; the last design of
 * a kind cannot be deleted. Reports that used it keep printing from their
 * saved version.
 */
export async function deletePreset(id: string): Promise<"deleted" | "last" | "missing"> {
  const row = await prisma.reportPreset.findUnique({ where: { id }, select: { kind: true, isDefault: true, deleted: true } });
  if (!row || row.deleted) return "missing";
  const next = await prisma.reportPreset.findFirst({
    where: { kind: row.kind, deleted: false, id: { not: id } },
    orderBy: { updatedAt: "desc" },
    select: { id: true },
  });
  if (!next) return "last";
  await prisma.$transaction([
    prisma.reportPreset.update({ where: { id }, data: { deleted: true, isDefault: false } }),
    ...(row.isDefault ? [prisma.reportPreset.update({ where: { id: next.id }, data: { isDefault: true } })] : []),
  ]);
  return "deleted";
}

/** Copies a preset, into the same kind or another one ("start the monthly design from the daily one"). */
export async function duplicatePreset(id: string, name: string, toKind: ReportKind | null, userId: string): Promise<PresetSummary | null> {
  const row = await prisma.reportPreset.findUnique({ where: { id } });
  if (!row) return null;
  const kind = toKind ?? (row.kind as ReportKind);
  const from = resolveDesign(row.design, row.kind as ReportKind);
  // Pages differ between kinds: the look carries over, the page list is the target kind's.
  const design = kind === row.kind ? from : { ...resolveDesign({ ...from, pages: [], pageTitles: {} }, kind), elements: from.elements.filter((e) => e.page === "COVER" || e.page.startsWith("page:")) };
  const created = await createPreset(kind, name, design, false, userId);
  return toSummary(created);
}

/** "+ New design": a copy of the kind's default, or a blank Classic / Command design. */
export async function newPreset(kind: ReportKind, name: string, start: "default" | DesignBase, userId: string): Promise<PresetSummary> {
  const design = start === "default" ? (await defaultDesignFor(kind)).design : defaultDesign(kind, start);
  const created = await createPreset(kind, name, design, false, userId);
  return toSummary(created);
}
