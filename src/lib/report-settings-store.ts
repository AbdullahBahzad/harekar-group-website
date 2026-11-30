import { prisma } from "@/lib/prisma";
import { resolveReportSettings, type ReportSettings } from "@/lib/report-settings";

/** The saved report settings over the defaults; the defaults alone if the table is missing or empty. */
export async function loadReportSettings(): Promise<ReportSettings> {
  const row = await prisma.reportSettings.findUnique({ where: { id: "default" }, select: { data: true } }).catch(() => null);
  return resolveReportSettings(row?.data);
}

/** The uploaded cover photo, or null for the default one. */
export async function loadCoverPhoto(): Promise<{ data: Buffer; type: string } | null> {
  const row = await prisma.reportSettings
    .findUnique({ where: { id: "default" }, select: { coverPhoto: true, coverPhotoType: true } })
    .catch(() => null);
  return row?.coverPhoto && row.coverPhotoType ? { data: Buffer.from(row.coverPhoto), type: row.coverPhotoType } : null;
}
