import * as cheerio from "cheerio";
import { safeFetchText } from "@/lib/safe-fetch";
import { sortByRelevance } from "@/lib/headline-relevance";
import { detectArticleDate, detectHeadlineDate } from "@/lib/headline-date";

/** `date` is `YYYY-MM-DD`, best-effort — `null` when no source in
 * `headline-date.ts` found one on the homepage. */
export type Headline = {
  title: string;
  url: string;
  date: string | null;
  /** Keyword fetching only: the keywords this headline matched, and where. */
  matched?: string[];
  matchedIn?: "title" | "article";
};

/**
 * Path segments that mark a link as a section index or taxonomy page rather
 * than a story — a listing an operator would never want to draft from.
 * Deliberately short: "categories" is excluded from this list on purpose,
 * because on at least one of the eleven sources a real article URL is
 * `/categories/<name>/<id>`, and excluding the segment would drop every
 * story from that outlet.
 */
const BLOCKED_SEGMENTS = new Set(["tag", "tags", "author", "authors"]);

/**
 * A generic (not per-site) guess at whether a URL points to a story rather
 * than a homepage, a nav link, or a listing page.
 *
 * There is no site-specific scraper here — the eleven outlets this draws
 * from are different enough in markup that hand-tuning eleven scrapers would
 * be eleven things to keep working as each site redesigns. What holds across
 * nearly every news CMS instead: an article URL carries either a long
 * hyphenated slug or a numeric id, and a listing page usually carries
 * neither.
 */
function looksLikeArticlePath(pathname: string): boolean {
  if (pathname === "/" || pathname === "") return false;
  const segments = pathname.toLowerCase().split("/").filter(Boolean);
  if (segments.some((s) => BLOCKED_SEGMENTS.has(s))) return false;
  const hyphens = (pathname.match(/-/g) ?? []).length;
  const hasLongDigitRun = /\d{3,}/.test(pathname);
  return hyphens >= 2 || hasLongDigitRun;
}

/**
 * Drops a time stamp some homepages print inside the headline's link —
 * "Yesterday, 20:53 Lebanon: …", "Today 11:17 …", "2 hours ago …",
 * "6-05-2026, 20:53 …" — so the report title is the headline alone.
 */
export function stripTimestamp(title: string): string {
  return title
    .replace(
      /^((yesterday|today|just now|\d+\s+(minutes?|mins?|hours?|hrs?|days?)\s+ago|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{4}-\d{2}-\d{2})[,\s]*)?(\d{1,2}:\d{2}(\s*[ap]m)?)?[,\s\-–|]*/i,
      "",
    )
    // A section name and date in front of the headline: "Kurdistan 30-11-2026 …".
    .replace(/^(\p{L}+\s+)?\d{1,2}[-/.]\d{1,2}[-/.]\d{4}\s+/u, "")
    .trim();
}

/**
 * Cap per source — a homepage check, not a full crawl. Applied *after*
 * sorting by relevance (below), so on a source with more candidates than
 * this a festival story loses its slot to a security one rather than the
 * cap being a coin flip on homepage position.
 */
const MAX_HEADLINES_PER_SOURCE = 20;

/**
 * Pulls candidate headlines off a news homepage.
 *
 * Selecting *which* of these matter for the bulletin stays a human decision
 * (see `reports.ts`) — this only replaces visiting each site and copying a
 * link by hand with a checklist of what is already on the front page.
 *
 * No headline text is invented: it comes from stripping tags out of the
 * anchor's own markup, joining what was several inline elements (a category
 * label, a date, the title) with spaces rather than cheerio's `.text()`,
 * which concatenates them with none.
 *
 * The returned list is ordered by `sortByRelevance` (security/political
 * stories first, festival/sport/culture last) rather than raw homepage
 * order — nothing is dropped by that sort, only reordered, so a story a
 * keyword heuristic misjudges is still one scroll away, not gone.
 */
export async function fetchHeadlines(sourceUrl: string): Promise<Headline[]> {
  const html = await safeFetchText(sourceUrl);
  if (!html) return [];

  let base: URL;
  try {
    base = new URL(sourceUrl);
  } catch {
    return [];
  }

  const $ = cheerio.load(html);
  const seen = new Map<string, { title: string; date: string | null }>();
  const now = new Date();

  $("a[href]").each((_, el) => {
    const anchor = $(el);
    const href = anchor.attr("href");
    if (!href) return;

    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      return;
    }
    if (url.origin !== base.origin) return;
    if (url.origin + url.pathname === base.origin + base.pathname) return;
    if (!looksLikeArticlePath(url.pathname)) return;

    const innerHtml = anchor.html() ?? "";
    const rawTitle = innerHtml
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
    const title = stripTimestamp(rawTitle);

    if (title.length < 15 || title.length > 180) return;
    if (!title.includes(" ")) return;

    const key = url.origin + url.pathname;
    if (!seen.has(key)) {
      // The date is read from the text as the site printed it, time and all.
      seen.set(key, { title, date: detectHeadlineDate($, anchor, rawTitle, now) });
    }
  });

  const found = Array.from(seen, ([url, { title, date }]) => ({
    title,
    url,
    date,
  }));
  const kept = sortByRelevance(found).slice(0, MAX_HEADLINES_PER_SOURCE);

  // The homepage is a poor witness for dates: most outlets print none there,
  // and the ones that do can sit beside the wrong story. The article page
  // states the date the outlet shows its readers, so that wins; the
  // homepage guess is kept only when the article cannot be read.
  const articleDates = await mapLimited(kept, ARTICLE_DATE_CONCURRENCY, (headline) => articleDate(headline.url));
  return kept.map((headline, i) => ({ ...headline, date: articleDates[i] ?? headline.date }));
}

/** Article pages read at once per outlet, so one fetch is not a burst of 20. */
const ARTICLE_DATE_CONCURRENCY = 5;

/**
 * Article dates already read, by URL. A story's publish date never changes,
 * and the same front page is fetched again and again through the day, so
 * each article is opened once. Bounded so a long-running server does not
 * grow it forever; misses are not stored, so a page that failed is retried.
 */
const articleDateCache = new Map<string, string>();
const ARTICLE_DATE_CACHE_MAX = 5000;

async function articleDate(url: string): Promise<string | null> {
  const cached = articleDateCache.get(url);
  if (cached) return cached;
  const html = await safeFetchText(url, 6000).catch(() => null);
  const date = html ? detectArticleDate(html) : null;
  if (date) {
    if (articleDateCache.size >= ARTICLE_DATE_CACHE_MAX) {
      const oldest = articleDateCache.keys().next().value;
      if (oldest !== undefined) articleDateCache.delete(oldest);
    }
    articleDateCache.set(url, date);
  }
  return date;
}

async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
