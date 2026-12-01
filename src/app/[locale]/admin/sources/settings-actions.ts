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
