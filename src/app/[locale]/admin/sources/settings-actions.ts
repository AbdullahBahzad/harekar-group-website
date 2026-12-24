"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { resolveReportSettings } from "@/lib/report-settings";

/**
 * Report settings: Save (as the default for every report from now on) and
 * Reset (back to the wording of Harekar's own report files). Open to the
 * same operators as the rest of the Sources station.
 */
async function assertReportsAccess(): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true, canManageReports: true },
  });
  if (!user?.isAdmin && !user?.canManageReports) throw new Error("Not authorised");
}

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/png", "image/jpeg"]);

export type ReportSettingsResult = { status: "ok" } | { status: "error"; reason: "photoType" | "photoSize" | "failed" };

/** `data` = the settings as JSON; `photo` = a new cover photo; `resetPhoto=1` = back to the template's photo. */
export async function saveReportSettings(formData: FormData): Promise<ReportSettingsResult> {
  await assertReportsAccess();

  let parsed: unknown = null;
  try {
    parsed = JSON.parse(String(formData.get("data") ?? "{}"));
  } catch {
    return { status: "error", reason: "failed" };
  }
  // Cleaned through the same rules the reports read with.
  const data = resolveReportSettings(parsed);

  let photo: { coverPhoto: Uint8Array<ArrayBuffer> | null; coverPhotoType: string | null } | null = null;
  const file = formData.get("photo");
  if (file instanceof File && file.size > 0) {
    if (!PHOTO_TYPES.has(file.type)) return { status: "error", reason: "photoType" };
    if (file.size > MAX_PHOTO_BYTES) return { status: "error", reason: "photoSize" };
    photo = { coverPhoto: new Uint8Array(await file.arrayBuffer()), coverPhotoType: file.type };
  } else if (formData.get("resetPhoto") === "1") {
    photo = { coverPhoto: null, coverPhotoType: null };
  }

  try {
    await prisma.reportSettings.upsert({
      where: { id: "default" },
      create: { id: "default", data, ...(photo ?? {}) },
      update: { data, ...(photo ?? {}) },
    });
  } catch (error) {
    console.error("Failed to save report settings", error);
    return { status: "error", reason: "failed" };
  }
  revalidatePath("/[locale]/admin/sources", "page");
  return { status: "ok" };
}

/** Everything back to Harekar's original wording, sections and photo. */
export async function resetReportSettings(): Promise<ReportSettingsResult> {
  await assertReportsAccess();
  try {
    await prisma.reportSettings.deleteMany({ where: { id: "default" } });
  } catch (error) {
    console.error("Failed to reset report settings", error);
    return { status: "error", reason: "failed" };
  }
  revalidatePath("/[locale]/admin/sources", "page");
  return { status: "ok" };
}

/** Forgets one thing the auto-filing learned (an event-type word or a place). */
export async function deleteLearnedTerm(id: string): Promise<void> {
  await assertReportsAccess();
  await prisma.learnedTerm.delete({ where: { id } }).catch(() => undefined);
  revalidatePath("/[locale]/admin/sources", "page");
}

/** Forgets everything the auto-filing learned. */
export async function clearLearnedTerms(): Promise<void> {
  await assertReportsAccess();
  await prisma.learnedTerm.deleteMany({});
  revalidatePath("/[locale]/admin/sources", "page");
}

/** Trains Harekar's own model now from every saved story (see `story-model-train.ts`). */
export async function trainModelNow(): Promise<void> {
  await assertReportsAccess();
  const { trainStoryModel } = await import("@/lib/story-model-train");
  await trainStoryModel();
  revalidatePath("/[locale]/admin/sources", "page");
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export type ReportLogoResult =
  | { status: "ok"; logo: { id: string; name: string } }
  | { status: "error"; reason: "logoType" | "logoSize" | "logoName" | "failed" };

/** Adds a logo to the report logo library (`name`, `file`: PNG or JPEG, at most 2 MB). */
export async function uploadReportLogo(formData: FormData): Promise<ReportLogoResult> {
  await assertReportsAccess();
  const name = String(formData.get("name") ?? "").trim().slice(0, 80);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0 || !PHOTO_TYPES.has(file.type)) return { status: "error", reason: "logoType" };
  if (file.size > MAX_LOGO_BYTES) return { status: "error", reason: "logoSize" };
  const label = name || file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 80);
  if (!label) return { status: "error", reason: "logoName" };
  try {
    const row = await prisma.reportLogo.create({
      data: { name: label, data: new Uint8Array(await file.arrayBuffer()), type: file.type },
      select: { id: true, name: true },
    });
    revalidatePath("/[locale]/admin/sources", "page");
    return { status: "ok", logo: row };
  } catch (error) {
    console.error("Failed to save report logo", error);
    return { status: "error", reason: "failed" };
  }
}

/** Removes a logo from the library. Reports that used it fall back to the default / original. */
export async function deleteReportLogo(id: string): Promise<void> {
  await assertReportsAccess();
  await prisma.reportLogo.deleteMany({ where: { id } });
  revalidatePath("/[locale]/admin/sources", "page");
}

export type AcronymResult =
  | { status: "ok"; acronym: { id: string; term: string; definition: string } }
  | { status: "error"; reason: "empty" | "duplicate" | "missing" | "failed"; existing?: string };

function cleanAcronym(formData: FormData) {
  return {
    term: String(formData.get("term") ?? "").replace(/\s+/g, " ").trim().slice(0, 24),
    definition: String(formData.get("definition") ?? "").replace(/\s+/g, " ").trim().slice(0, 160),
  };
}

/**
 * Adds an acronym (`term`, `definition`), or changes one when `id` is given.
 * Duplicates are refused whatever their case: "MSR already exists".
 */
export async function saveAcronym(formData: FormData): Promise<AcronymResult> {
  await assertReportsAccess();
  const id = String(formData.get("id") ?? "").trim() || null;
  const { term, definition } = cleanAcronym(formData);
  if (!term || !definition) return { status: "error", reason: "empty" };
  const key = term.toLowerCase();
  const clash = await prisma.reportAcronym.findUnique({ where: { key }, select: { id: true, term: true } });
  if (clash && clash.id !== id) return { status: "error", reason: "duplicate", existing: clash.term };
  try {
    const select = { id: true, term: true, definition: true } as const;
    const acronym = id
      ? await prisma.reportAcronym.update({ where: { id }, data: { term, key, definition }, select })
      : await prisma.reportAcronym.create({ data: { term, key, definition }, select });
    revalidatePath("/[locale]/admin/sources", "page");
    return { status: "ok", acronym };
  } catch (error) {
    if ((error as { code?: string }).code === "P2025") return { status: "error", reason: "missing" };
    if ((error as { code?: string }).code === "P2002") return { status: "error", reason: "duplicate", existing: term };
    console.error("Failed to save acronym", error);
    return { status: "error", reason: "failed" };
  }
}

/** Takes an acronym off the list. */
export async function deleteAcronym(id: string): Promise<void> {
  await assertReportsAccess();
  await prisma.reportAcronym.deleteMany({ where: { id } });
  revalidatePath("/[locale]/admin/sources", "page");
}

/** Puts a new picture in a library logo, keeping its name: every design using it shows the new one. */
export async function replaceReportLogo(formData: FormData): Promise<ReportLogoResult> {
  await assertReportsAccess();
  const id = String(formData.get("id") ?? "");
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0 || !PHOTO_TYPES.has(file.type)) return { status: "error", reason: "logoType" };
  if (file.size > MAX_LOGO_BYTES) return { status: "error", reason: "logoSize" };
  try {
    const row = await prisma.reportLogo.update({
      where: { id },
      data: { data: new Uint8Array(await file.arrayBuffer()), type: file.type },
      select: { id: true, name: true },
    });
    revalidatePath("/[locale]/admin/sources", "page");
    return { status: "ok", logo: row };
  } catch (error) {
    console.error("Failed to replace report logo", error);
    return { status: "error", reason: "failed" };
  }
}
