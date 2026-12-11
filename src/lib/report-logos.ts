import { readFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";

/**
 * Which logos go on a report (client request, 11 Dec 2026: "change the logo
 * when we generate a report — Harekar's and the client's").
 *
 * - Harekar's logo: the one Report settings picks (`harekarLogoId`), else the
 *   original file. One download can ask for another with `?hlogo=<id>` or
 *   `?hlogo=original`.
 * - The client's logo: the chosen client's own, as before. One download can
 *   ask for any library logo with `?clogo=<id>` (even with no client chosen)
 *   or none with `?clogo=none`.
 */

const ORIGINAL_LOGO = path.join(process.cwd(), "public", "pdf", "harekar-guarding-logo.png");

/** Logos for one download, as the request asked (raw query values). */
export type LogoChoice = { harekar?: string | null; client?: string | null };

export type ReportLogoInfo = { id: string; name: string };

export async function listReportLogos(): Promise<ReportLogoInfo[]> {
  return prisma.reportLogo
    .findMany({ select: { id: true, name: true }, orderBy: { createdAt: "desc" } })
    .catch(() => []);
}

async function logoBytes(id: string | null | undefined): Promise<Buffer | null> {
  if (!id || id.length > 64) return null;
  const row = await prisma.reportLogo.findUnique({ where: { id }, select: { data: true } }).catch(() => null);
  return row ? Buffer.from(row.data) : null;
}

export function originalHarekarLogo(): Promise<Buffer> {
  return readFile(ORIGINAL_LOGO);
}

/**
 * Harekar's logo for a report: the one asked for, else Report settings'
 * default, else the original. A logo deleted from the library falls back.
 */
export async function harekarLogoFor(choice: string | null | undefined, defaultId: string | null): Promise<Buffer> {
  if (choice === "original") return originalHarekarLogo();
  return (await logoBytes(choice)) ?? (await logoBytes(defaultId)) ?? originalHarekarLogo();
}

/**
 * The client-logo override for a report: `undefined` = keep the chosen
 * client's own logo, `null` = no client logo, bytes = that library logo.
 */
export async function clientLogoOverride(choice: string | null | undefined): Promise<Buffer | null | undefined> {
  if (!choice) return undefined;
  if (choice === "none") return null;
  return (await logoBytes(choice)) ?? undefined;
}

/** `?hlogo=` and `?clogo=` of a request (admin downloads only). */
export function requestedLogos(request: Request): LogoChoice {
  const search = new URL(request.url).searchParams;
  return { harekar: search.get("hlogo"), client: search.get("clogo") };
}
