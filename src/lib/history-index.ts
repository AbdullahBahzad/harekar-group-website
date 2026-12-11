import { prisma } from "@/lib/prisma";
import { eventToItem } from "@/lib/report-load";
import { placesOf } from "@/lib/report-geo";
import type { EventPlace, Region, ReportNewsItem } from "@/lib/report-shape";

/**
 * The History index: every saved report — Daily Security Reports and Short
 * Summaries — as a small entry with its dates and, per story, only what the
 * filters need. The Year → Month → Week → Day columns and the export are
 * built from it (client design, 28 Nov 2026), in the admin and the client
 * portal alike. A full report is loaded only when it is opened.
 *
 * Reports are filed under the day they were **made** (Baghdad time), even
 * when their report date was changed by hand; both dates are kept.
 */

export type HistoryStyle = "DAILY" | "SHORT";

export type HistoryEvent = {
  scope: Region | null;
  category: string | null;
  classification: string | null;
  severity: string | null;
  places: EventPlace[];
  date: string;
};

export type HistoryEntry = {
  id: string;
  style: HistoryStyle;
  /** The day the report covers, `YYYY-MM-DD`. */
  reportDate: string;
  /** The day it was made, `YYYY-MM-DD` in Baghdad time — where History files it. */
  madeOn: string;
  /** The time it was made, `HH:MM` in Baghdad time — tells same-day reports apart. */
  madeAt: string;
  /** The report date differs from the day it was made. */
  dateByHand: boolean;
  itemCount: number;
  events: HistoryEvent[];
  /** Short Summaries: the client they were made for. */
  clientName: string | null;
};

const BAGHDAD_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad", year: "numeric", month: "2-digit", day: "2-digit" });
export const baghdadDay = (date: Date) => BAGHDAD_DAY.format(date);
const BAGHDAD_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Baghdad", hour: "2-digit", minute: "2-digit", hour12: false });
export const baghdadTime = (date: Date) => BAGHDAD_TIME.format(date);
const utcDay = (date: Date) => date.toISOString().slice(0, 10);

function toEvent(item: ReportNewsItem, date: string): HistoryEvent {
  return {
    scope: item.region ?? null,
    category: item.category ?? null,
    classification: item.classification ?? null,
    severity: item.severity ?? null,
    // Only what the filters and the map need.
    places: placesOf(item).map((p) => ({ governorate: p.governorate, area: null, latitude: p.latitude, longitude: p.longitude })),
    date,
  };
}

/**
 * Every saved report. `portal`: as a client sees them — all Daily reports,
 * and the Short Summaries made for no client or for `clientId`.
 */
export async function loadHistoryIndex({ portal = false, clientId = null }: { portal?: boolean; clientId?: string | null } = {}): Promise<HistoryEntry[]> {
  const [daily, events, shorts, clients] = await Promise.all([
    prisma.dailyReport.findMany({ select: { id: true, date: true, createdAt: true }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] }),
    prisma.reportEvent.findMany(),
    prisma.shortSummary
      .findMany({
        where: portal ? { OR: [{ clientId: null }, ...(clientId ? [{ clientId }] : [])] } : {},
        orderBy: { date: "desc" },
      })
      .catch(() => []),
    prisma.reportClient.findMany({ select: { id: true, name: true } }).catch(() => []),
  ]);
  const clientName = new Map(clients.map((c) => [c.id, c.name]));

  const byReport = new Map<string, HistoryEvent[]>();
  for (const row of events) {
    const list = byReport.get(row.reportId) ?? [];
    list.push(toEvent(eventToItem(row), utcDay(row.occurredOn)));
    byReport.set(row.reportId, list);
  }

  const entries: HistoryEntry[] = daily.map((r) => {
    const reportDate = utcDay(r.date);
    const madeOn = baghdadDay(r.createdAt);
    const list = byReport.get(r.id) ?? [];
    return { id: r.id, style: "DAILY", reportDate, madeOn, madeAt: baghdadTime(r.createdAt), dateByHand: reportDate !== madeOn, itemCount: list.length, events: list, clientName: null };
  });
  const dailyDate = new Map(daily.map((r) => [r.id, utcDay(r.date)]));
  for (const s of shorts) {
    const reportDate = utcDay(s.date);
    const madeOn = baghdadDay(s.createdAt);
    // Short Summaries take the date of the Daily report they were made from:
    // only a different date than that one was changed by hand.
    const fromDate = s.sourceReportId ? dailyDate.get(s.sourceReportId) : undefined;
    const items = (Array.isArray(s.items) ? s.items : []) as unknown as ReportNewsItem[];
    entries.push({
      id: s.id,
      style: "SHORT",
      reportDate,
      madeOn,
      madeAt: baghdadTime(s.createdAt),
      dateByHand: fromDate ? reportDate !== fromDate : reportDate !== madeOn,
      itemCount: items.length,
      events: items.map((item) => toEvent(item, reportDate)),
      clientName: s.clientId ? (clientName.get(s.clientId) ?? null) : null,
    });
  }
  return entries;
}
