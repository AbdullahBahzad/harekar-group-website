import type { ConsoleReport, ReportNewsItem } from "@/lib/report-shape";
import { placesOf } from "@/lib/report-geo";

/**
 * The "Before you publish" checks on a Daily report draft (client brief,
 * 22 Dec 2026): empty weather, no summary, a story with no location or no
 * source, and possible duplicates — the same story twice in this draft, or a
 * story already filed in a recent report. Warnings only: the analyst may
 * still save. Client-safe.
 */

/** One web address, without what does not change the page it names. */
export function sameStoryUrl(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url.trim());
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|ref$|amp$)/i.test(key)) u.searchParams.delete(key);
    }
    const query = u.searchParams.toString();
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "").replace(/\/amp$/, "")}${query ? `?${query}` : ""}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

/** The words of a headline that say what it is about, in any script. */
function titleWords(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .normalize("NFKC")
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= 3),
  );
}

/** How alike two headlines are: shared words over all words (0–1). */
export function titleLikeness(a: string, b: string): number {
  const wa = titleWords(a);
  const wb = titleWords(b);
  if (wa.size === 0 || wb.size === 0) return 0;
  let shared = 0;
  for (const word of wa) if (wb.has(word)) shared += 1;
  return shared / (wa.size + wb.size - shared);
}

/** Same link, or headlines that share most of their words. */
export function looksLikeSameStory(
  a: Pick<ReportNewsItem, "title" | "url">,
  b: Pick<ReportNewsItem, "title" | "url">,
): boolean {
  const ua = sameStoryUrl(a.url);
  if (ua && ua === sameStoryUrl(b.url)) return true;
  const ta = a.title.trim();
  const tb = b.title.trim();
  if (!ta || !tb) return false;
  if (ta.toLowerCase() === tb.toLowerCase()) return true;
  return titleLikeness(ta, tb) >= 0.6;
}

export type PublishWarning =
  | { kind: "noWeather" }
  | { kind: "noSummary" }
  | { kind: "noLocation"; story: number }
  | { kind: "noSource"; story: number }
  | { kind: "duplicate"; story: number; other: number }
  | { kind: "filedBefore"; story: number; date: string };

/** How many days back "already filed" looks, counting the report's own day. */
const FILED_BEFORE_DAYS = 3;

/**
 * Every warning for this draft. Story numbers are 1-based, in the order the
 * analyst sees them. `recent` is the console's recent reports; the one being
 * edited (`editingId`) is left out so a report is not its own duplicate.
 */
export function publishWarnings({
  weather,
  summary,
  items,
  date,
  recent = [],
  editingId = null,
}: {
  weather: string;
  summary: string;
  items: ReportNewsItem[];
  date: string;
  recent?: Pick<ConsoleReport, "id" | "date" | "content">[];
  editingId?: string | null;
}): PublishWarning[] {
  const warnings: PublishWarning[] = [];
  if (!weather.trim()) warnings.push({ kind: "noWeather" });
  if (!summary.trim()) warnings.push({ kind: "noSummary" });

  items.forEach((item, i) => {
    const hasPlace = placesOf(item).some((p) => p.governorate || p.area || p.latitude != null);
    if (!hasPlace && !item.governorate && !item.area) warnings.push({ kind: "noLocation", story: i + 1 });
    if (!item.url?.trim()) warnings.push({ kind: "noSource", story: i + 1 });
  });

  items.forEach((item, i) => {
    for (let j = 0; j < i; j += 1) {
      if (looksLikeSameStory(item, items[j])) {
        warnings.push({ kind: "duplicate", story: i + 1, other: j + 1 });
        return;
      }
    }
  });

  const day = Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
  const window = recent.filter((report) => {
    if (report.id === editingId) return false;
    const reportDay = Date.parse(`${report.date.slice(0, 10)}T00:00:00Z`);
    return Number.isFinite(day) && reportDay <= day && day - reportDay < FILED_BEFORE_DAYS * 86_400_000;
  });
  items.forEach((item, i) => {
    for (const report of window) {
      if (report.content.items.some((saved) => looksLikeSameStory(item, saved))) {
        warnings.push({ kind: "filedBefore", story: i + 1, date: report.date.slice(0, 10) });
        return;
      }
    }
  });

  return warnings;
}
