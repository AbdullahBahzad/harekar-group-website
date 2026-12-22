import { prisma } from "@/lib/prisma";
import { acronymsUsedIn, DEFAULT_ACRONYMS, sortAcronyms, type Acronym } from "@/lib/pdf/acronyms";
import { loadReportSettings } from "@/lib/report-settings-store";

/**
 * The acronym list as edited on the website, A–Z. Server-only. If the table
 * cannot be read (a server not yet migrated, a database hiccup) the reports
 * still print the built-in list rather than none.
 */
export async function loadAcronyms(): Promise<Acronym[]> {
  try {
    const rows = await prisma.reportAcronym.findMany({ select: { term: true, definition: true } });
    return sortAcronyms(rows);
  } catch (error) {
    console.error("Acronyms unreadable; printing the built-in list", error);
    return sortAcronyms(DEFAULT_ACRONYMS);
  }
}

/** For the admin list: with ids. */
export async function listAcronymsForAdmin(): Promise<{ id: string; term: string; definition: string }[]> {
  try {
    const rows = await prisma.reportAcronym.findMany({ select: { id: true, term: true, definition: true } });
    return sortAcronyms(rows);
  } catch {
    return [];
  }
}

/** What one story contributes to "only the acronyms this report uses". */
type StoryText = { title?: string | null; body?: string | null; classification?: string | null; shortSummary?: string | null };

/**
 * The acronyms one report prints: the whole list, or — when Report settings
 * say so — only those its stories use (their headline, text and event type).
 */
export async function acronymsForReport(stories: readonly StoryText[], extra: readonly string[] = []): Promise<Acronym[]> {
  const [list, settings] = await Promise.all([loadAcronyms(), loadReportSettings()]);
  if (settings.acronymsPrint !== "used") return list;
  const texts = [
    ...extra,
    ...stories.flatMap((s) => [s.title ?? "", s.body ?? "", s.classification ?? "", s.shortSummary ?? ""]),
  ];
  return acronymsUsedIn(list, texts);
}
