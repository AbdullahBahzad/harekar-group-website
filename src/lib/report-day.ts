/**
 * "Today" for reports is today in Baghdad, whatever the server's clock zone.
 * A report is stored on its day at UTC midnight (`<input type="date">`), so
 * these compare as plain day strings / UTC-midnight instants.
 * Client-safe: no Node or database imports.
 */

const BAGHDAD_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Baghdad",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today in Baghdad as "YYYY-MM-DD". */
export function reportToday(now: Date = new Date()): string {
  return BAGHDAD_DAY.format(now);
}

/** Whether a "YYYY-MM-DD" day is after today in Baghdad. */
export function isFutureReportDay(day: string, now: Date = new Date()): boolean {
  return day.slice(0, 10) > reportToday(now);
}

/**
 * The Prisma `where` that keeps reports dated after today out of everything
 * readers see (public page, portal, Ask). Harekar found a report dated a day
 * ahead showing on the public page (brief, 22 Dec 2026).
 */
export function publishedReportsWhere(now: Date = new Date()) {
  return { date: { lte: new Date(`${reportToday(now)}T00:00:00.000Z`) } };
}
