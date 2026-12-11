import { load as cheerioLoad, type Cheerio, type CheerioAPI } from "cheerio";
import type { AnyNode } from "domhandler";

/**
 * Best-effort publish date for a headline, for the date-range filter in the
 * console.
 *
 * There is no consistent signal across the eleven sources for this: one
 * exposes a machine-readable `datetime` attribute, one writes relative text
 * ("Today, 18:00") into a `<time>` tag, one embeds a date directly in the
 * headline text, and several expose nothing on the homepage at all — the
 * publish date only exists on the article page itself, which fetching for
 * every candidate headline would mean one extra request per story just to
 * maybe find a date. So this only reads what the homepage already hands
 * over; a headline with no detectable date comes back `null` and the range
 * filter leaves it alone rather than guessing it out of range.
 */

/** Searches outward from the link for a `<time>` element sharing its story card. */
function findNearbyTimeHint(
  $: CheerioAPI,
  anchor: Cheerio<AnyNode>,
): string | null {
  let container = anchor;
  for (let level = 0; level < 4; level++) {
    container = container.parent();
    if (container.length === 0) break;

    const time = container.find("time").first();
    if (time.length > 0) {
      const datetime = time.attr("datetime");
      if (datetime) return datetime;
      const text = time.text().trim();
      if (text) return text;
    }
  }
  return null;
}

/**
 * A DD-MM-YYYY / DD/MM/YYYY or YYYY-MM-DD run. Iraqi and Kurdish outlets
 * write day first (Kurdiu prints "11/12/2026 - 11:45" for 11 December), so a
 * slashed date is read day/month, never the US month/day.
 */
const EMBEDDED_DATE_PATTERN =
  /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b|\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/;

/** The outlets are Iraqi: a story's day is its day in Baghdad, not in UTC. */
const BAGHDAD_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Baghdad",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** `YYYY-MM-DD` of an instant, as the calendar reads in Baghdad. */
export function baghdadDay(instant: Date): string {
  return BAGHDAD_DAY.format(instant);
}

/** An ISO-style stamp that names its own offset ("…Z", "…+03:00"). */
const ZONED_STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

function toIsoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  // Rejects e.g. 31-02-2026: Date normalises it into March, which no longer
  // matches the day/month that was asked for.
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

function relativeToIso(hint: string, now: Date): string | null {
  const lower = hint.toLowerCase();
  const hoursAgo = /\b(\d+)\s*hours? ago\b/.exec(lower);
  if (hoursAgo) return baghdadDay(new Date(now.getTime() - Number(hoursAgo[1]) * 3_600_000));
  const daysAgo = /\b(\d+)\s*days? ago\b/.exec(lower);
  if (daysAgo) return baghdadDay(new Date(now.getTime() - Number(daysAgo[1]) * 86_400_000));
  if (/\btoday\b/.test(lower) || /\bminutes? ago\b/.test(lower) || /\bjust now\b/.test(lower) || /\ban hour ago\b/.test(lower)) {
    return baghdadDay(now);
  }
  if (/\byesterday\b/.test(lower)) {
    return baghdadDay(new Date(now.getTime() - 86_400_000));
  }
  return null;
}

/** Turns whatever raw text was found near (or in) the headline into `YYYY-MM-DD`, or gives up. */
export function parseDateHint(hint: string, now: Date = new Date()): string | null {
  // A stamp with its own offset is an exact moment: read its Baghdad day
  // (Kurdistan24's 23:40 on the 10th must stay the 10th).
  const trimmed = hint.trim();
  if (ZONED_STAMP.test(trimmed)) {
    const instant = new Date(trimmed);
    if (!Number.isNaN(instant.getTime())) return baghdadDay(instant);
  }

  const relative = relativeToIso(hint, now);
  if (relative) return relative;

  const embedded = EMBEDDED_DATE_PATTERN.exec(hint);
  if (embedded) {
    if (embedded[1]) {
      // DD-MM-YYYY — the convention already used elsewhere in this codebase
      // (see the sample Daily Security Report's own "17/08/2025" dates).
      return toIsoDate(Number(embedded[3]), Number(embedded[2]), Number(embedded[1]));
    }
    // YYYY-MM-DD
    return toIsoDate(Number(embedded[4]), Number(embedded[5]), Number(embedded[6]));
  }

  // A real `datetime` attribute is usually already ISO-ish ("2026-09-07
  // 19:38:17") — let the platform parser take a shot at anything else.
  // ("10 December 2026") — read the calendar day as written, never shifted
  // through UTC.
  const parsed = new Date(hint);
  if (!Number.isNaN(parsed.getTime()) && /\d{4}/.test(hint)) {
    return toIsoDate(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
  }

  return null;
}

/**
 * Best-effort publish date for one headline. Checks a `<time>` element
 * sharing the story's card first, then falls back to a date pattern
 * embedded directly in the headline's own text (the only signal at all on
 * outlets that write e.g. "07-09-2026" straight into the title).
 */
export function detectHeadlineDate(
  $: CheerioAPI,
  anchor: Cheerio<AnyNode>,
  title: string,
  now: Date = new Date(),
): string | null {
  const nearby = findNearbyTimeHint($, anchor);
  if (nearby) {
    const parsed = parseDateHint(nearby, now);
    if (parsed) return parsed;
  }
  return parseDateHint(title, now);
}

/**
 * The publish date an article page itself states — the date the reader sees
 * on the outlet's website. Checked in order of how reliable the signal is:
 * the machine-readable meta tags most outlets carry (Shafaq, 964, Channel8,
 * Rudaw, Kurdistan24), then the JSON-LD `datePublished`, then a `<time>` in
 * the article, then the first date printed just after the headline (PUK
 * writes "01:33 PM - 2026-12-08" under its `<h1>`, Kurdiu "11/12/2026 - 11:45").
 */
export function detectArticleDate(html: string, now: Date = new Date()): string | null {
  const $ = cheerioLoad(html);
  const metas = [
    'meta[property="article:published_time"]',
    'meta[property="og:published_time"]',
    'meta[name="article:published_time"]',
    'meta[itemprop="datePublished"]',
    'meta[name="pubdate"]',
    'meta[name="publishdate"]',
    'meta[name="publish-date"]',
    'meta[name="date"]',
  ];
  for (const selector of metas) {
    const content = $(selector).attr("content");
    const parsed = content ? parseDateHint(content, now) : null;
    if (parsed) return parsed;
  }

  const ld = /"datePublished"\s*:\s*"([^"]+)"/.exec(html);
  if (ld) {
    const parsed = parseDateHint(ld[1], now);
    if (parsed) return parsed;
  }

  const itemprop = $('[itemprop="datePublished"]').first();
  const itempropValue = itemprop.attr("datetime") ?? itemprop.attr("content") ?? itemprop.text();
  if (itempropValue) {
    const parsed = parseDateHint(itempropValue, now);
    if (parsed) return parsed;
  }

  // Text right after the headline: the article's own byline/date line.
  const h1 = $("h1").first();
  if (h1.length > 0) {
    const time = h1.parent().find("time").first();
    const timeValue = time.attr("datetime") ?? time.text();
    if (timeValue) {
      const parsed = parseDateHint(timeValue, now);
      if (parsed) return parsed;
    }
    const outer = $.html(h1);
    const at = html.indexOf(outer);
    if (at >= 0) {
      const after = html
        .slice(at + outer.length, at + outer.length + 4000)
        .replace(/<[^>]+>/g, " ");
      const embedded = EMBEDDED_DATE_PATTERN.exec(after);
      if (embedded) {
        const parsed = parseDateHint(embedded[0], now);
        if (parsed) return parsed;
      }
    }
  }

  // Pages with no `<h1>` (Kurdiu): the date line beside a clock icon, or an
  // element whose class names it a date.
  const stamped = [
    ...$('[class*="fa-clock"]').parent().toArray(),
    ...$('[class*="date"], [class*="Date"], [class*="publish"]').toArray(),
  ];
  for (const el of stamped.slice(0, 10)) {
    const embedded = EMBEDDED_DATE_PATTERN.exec($(el).text());
    if (embedded) {
      const parsed = parseDateHint(embedded[0], now);
      if (parsed) return parsed;
    }
  }
  return null;
}
