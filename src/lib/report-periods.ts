/**
 * The periods a report can be exported for, worked out from one day (or, for
 * custom dates, from two). Client-safe: plain date arithmetic on
 * `YYYY-MM-DD` strings, all in UTC so a day never shifts with the viewer's
 * time zone.
 *
 * Week = Saturday to Friday, confirmed by the client on 29 Nov 2026.
 */

export const PERIOD_KINDS = ["WEEKLY", "MONTHLY", "SIXMONTH", "YEARLY", "CUSTOM"] as const;
export type PeriodKind = (typeof PERIOD_KINDS)[number];

/** 6 = Saturday (getUTCDay numbering). */
export const WEEK_STARTS_ON = 6;

export type Period = { kind: PeriodKind; from: string; to: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const parse = (day: string) => new Date(`${day}T00:00:00Z`);
export const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parse(value).getTime());

export function periodFor(kind: PeriodKind, day: string, to?: string): Period | null {
  if (!isDay(day)) return null;
  const d = parse(day);
  switch (kind) {
    case "WEEKLY": {
      const back = (d.getUTCDay() - WEEK_STARTS_ON + 7) % 7;
      const start = new Date(d);
      start.setUTCDate(d.getUTCDate() - back);
      const end = new Date(start);
      end.setUTCDate(start.getUTCDate() + 6);
      return { kind, from: iso(start), to: iso(end) };
    }
    case "MONTHLY": {
      const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
      const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
      return { kind, from: iso(start), to: iso(end) };
    }
    case "SIXMONTH": {
      // January–June or July–December (client brief, 22 Dec 2026: "6-month").
      const firstHalf = d.getUTCMonth() < 6;
      const y = d.getUTCFullYear();
      return { kind, from: firstHalf ? `${y}-01-01` : `${y}-07-01`, to: firstHalf ? `${y}-06-30` : `${y}-12-31` };
    }
    case "YEARLY":
      return { kind, from: `${d.getUTCFullYear()}-01-01`, to: `${d.getUTCFullYear()}-12-31` };
    case "CUSTOM": {
      if (!to || !isDay(to)) return null;
      const [a, b] = day <= to ? [day, to] : [to, day];
      // A year and a bit at most, so one export cannot ask for everything.
      if ((parse(b).getTime() - parse(a).getTime()) / 86_400_000 > 400) return null;
      return { kind, from: a, to: b };
    }
  }
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "13 – 19 November 2026", "01 – 31 October 2026", "01 September – 15 October 2026". */
export function periodLabel({ from, to }: { from: string; to: string }): string {
  const a = parse(from);
  const b = parse(to);
  const dd = (d: Date) => String(d.getUTCDate()).padStart(2, "0");
  const month = (d: Date) => MONTHS[d.getUTCMonth()];
  if (a.getUTCFullYear() !== b.getUTCFullYear()) {
    return `${dd(a)} ${month(a)} ${a.getUTCFullYear()} – ${dd(b)} ${month(b)} ${b.getUTCFullYear()}`;
  }
  if (a.getUTCMonth() !== b.getUTCMonth()) {
    return `${dd(a)} ${month(a)} – ${dd(b)} ${month(b)} ${b.getUTCFullYear()}`;
  }
  return `${dd(a)} – ${dd(b)} ${month(b)} ${b.getUTCFullYear()}`;
}

export const PERIOD_TITLE: Record<PeriodKind, string> = {
  WEEKLY: "Weekly Security Report",
  MONTHLY: "Monthly Security Report",
  SIXMONTH: "Six-Month Security Report",
  YEARLY: "Yearly Security Report",
  CUSTOM: "Security Report Risk Assessment",
};
