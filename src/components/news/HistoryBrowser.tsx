"use client";

import { LogoChoices } from "@/components/admin/ReportLogos";
import type { ReportLogoInfo } from "@/lib/report-logos";
import { ReportLookEditor } from "@/components/admin/ReportLookEditor";
import { DEFAULT_REPORT_STYLE, encodeLook, sameStyle, type ReportStyle } from "@/lib/report-style";
import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { NO_NEWS_FILTERS, NewsFilters, filtersActive, newsMatches, pinsFor, type NewsFilterState } from "@/components/news/NewsFilters";
import type { HistoryEntry, HistoryStyle } from "@/lib/history-index";
import { periodFor, periodLabel, type PeriodKind } from "@/lib/report-periods";
import { REGIONS, THREAT_LEVELS, type Region, type ThreatLevel } from "@/lib/report-shape";
import {
  createShortSummary,
  deleteShortSummary,
  loadShortSummary,
  saveShortSummary,
  type ShortSummaryEdit,
} from "@/app/[locale]/admin/sources/history-actions";

/**
 * History, as Harekar designed it (28 Nov 2026, page 3): filters on top, then
 * Year → Month → Week → Day → Reports columns, opened from left to right,
 * and the Export underneath, whose options follow what is open. The same in
 * the admin and the client portal; the portal has no editing.
 *
 * Reports are filed under the day they were made; a report whose own date
 * was changed by hand says so. Weeks run Saturday to Friday, like the
 * Weekly report.
 */

type Mode = "admin" | "portal";
type ExportKind = "DAY" | PeriodKind;

const DAY_MS = 86_400_000;
const shift = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const monthEnd = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);

const box = "rounded-md border px-2.5 py-2 text-xs transition-colors";
const btn =
  "border-gold/40 text-gold-deep hover:bg-gold hover:text-ink inline-flex min-h-8 cursor-pointer items-center rounded-md border bg-white px-2.5 text-[11px] transition-colors disabled:opacity-40";
const btnDanger =
  "border-status-critical/40 text-status-critical hover:bg-status-critical hover:text-ink inline-flex min-h-8 cursor-pointer items-center rounded-md border bg-white px-2.5 text-[11px] transition-colors disabled:opacity-40";
const control = "border-bone/16 text-bone focus:border-gold min-h-9 rounded-md border bg-white px-2 text-xs outline-none";

export default function HistoryBrowser({
  mode,
  entries,
  clients = [],
  ownClientName = null,
  sourceLinks,
  defaultLook = DEFAULT_REPORT_STYLE,
  logos: initialLogos = [],
  onEditDaily,
  onDeleteDaily,
  dailyExtras,
}: {
  mode: Mode;
  entries: HistoryEntry[];
  /** Admin: report clients, for the client logo option. */
  clients?: { id: string; name: string }[];
  /** Portal: the viewer's own report client, when their account is linked to one. */
  ownClientName?: string | null;
  /** Report settings: which report kinds may print source links. */
  sourceLinks: Record<PeriodKind, boolean>;
  /** Admin: Report settings' default look, the start of "own look for this download". */
  defaultLook?: ReportStyle;
  /** Admin: the report logo library, for Harekar's and the client's logo on one download. */
  logos?: ReportLogoInfo[];
  onEditDaily?: (id: string) => void;
  onDeleteDaily?: (id: string) => void;
  /** Admin: more under a Daily report card (e.g. email it). */
  dailyExtras?: (id: string) => ReactNode;
}) {
  const t = useTranslations("reportVocab.history");
  const v = useTranslations("reportVocab");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const admin = mode === "admin";

  const fmt = useMemo(() => {
    const make = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...o });
    const month = make({ month: "long" });
    const monthYear = make({ month: "long", year: "numeric" });
    const dayShort = make({ weekday: "short", day: "numeric" });
    const dayLong = make({ weekday: "long", day: "numeric", month: "long" });
    const full = make({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const short = make({ day: "numeric", month: "short", year: "numeric" });
    const d = (day: string) => new Date(`${day}T00:00:00Z`);
    return {
      month: (ym: string) => month.format(d(`${ym}-01`)),
      monthYear: (ym: string) => monthYear.format(d(`${ym}-01`)),
      dayShort: (day: string) => dayShort.format(d(day)),
      dayLong: (day: string) => dayLong.format(d(day)),
      full: (day: string) => full.format(d(day)),
      short: (day: string) => short.format(d(day)),
    };
  }, [locale]);

  // ---- filters ---------------------------------------------------------------
  const [filters, setFilters] = useState<NewsFilterState>(NO_NEWS_FILTERS);
  const [style, setStyle] = useState<"" | HistoryStyle>("");
  const visible = useMemo(
    () =>
      entries.filter(
        (e) => (!style || e.style === style) && (!filtersActive(filters) || e.events.some((ev) => newsMatches(filters, ev))),
      ),
    [entries, style, filters],
  );
  const pins = useMemo(
    () => pinsFor(visible.flatMap((e) => e.events.map((ev, i) => ({ id: `${e.id}-${i}`, title: e.reportDate, places: ev.places })))),
    [visible],
  );

  // ---- columns ---------------------------------------------------------------
  const count = (pred: (e: HistoryEntry) => boolean) => visible.filter(pred).length;
  const latest = visible.reduce<string | null>((a, e) => (!a || e.madeOn > a ? e.madeOn : a), null);
  // Until something is picked, the newest day is open.
  const [picked, setPicked] = useState(false);
  const [yearSel, setYear] = useState<string | null>(null);
  const [monthSel, setMonth] = useState<string | null>(null);
  const [weekSel, setWeek] = useState<string | null>(null);
  const [daySel, setDaySel] = useState<string | null>(null);
  const year = picked ? yearSel : (latest?.slice(0, 4) ?? null);
  const month = picked ? monthSel : (latest?.slice(0, 7) ?? null);
  const week = picked ? weekSel : latest ? periodFor("WEEKLY", latest)!.from : null;
  const day = picked ? daySel : latest;
  const setDay = (d: string | null) => {
    if (!picked) {
      setPicked(true);
      setYear(year);
      setMonth(month);
      setWeek(week);
    }
    setDaySel(d);
  };

  const years = [...new Set(visible.map((e) => e.madeOn.slice(0, 4)))].sort().reverse();
  const months = year ? [...new Set(visible.filter((e) => e.madeOn.startsWith(year)).map((e) => e.madeOn.slice(0, 7)))].sort().reverse() : [];
  // Saturday-to-Friday weeks touching the open month, shown clipped to it.
  const weeks = ((): { from: string; to: string; shownFrom: string; shownTo: string }[] => {
    if (!month) return [];
    const last = monthEnd(month);
    const list: { from: string; to: string; shownFrom: string; shownTo: string }[] = [];
    for (let d = `${month}-01`; d <= last; d = shift(d, 1)) {
      const p = periodFor("WEEKLY", d)!;
      if (!list.some((w) => w.from === p.from)) {
        list.push({ from: p.from, to: p.to, shownFrom: p.from < `${month}-01` ? `${month}-01` : p.from, shownTo: p.to > last ? last : p.to });
      }
    }
    return list;
  })();
  const openWeek = weeks.find((w) => w.from === week) ?? null;
  const days: string[] = [];
  if (openWeek) for (let d = openWeek.shownFrom; d <= openWeek.shownTo; d = shift(d, 1)) days.push(d);
  const dayReports = day ? visible.filter((e) => e.madeOn === day).sort((a, b) => (a.style === b.style ? b.madeAt.localeCompare(a.madeAt) : a.style === "DAILY" ? -1 : 1)) : [];

  const pickYear = (y: string) => {
    setPicked(true);
    setYear(y);
    const m = [...new Set(visible.filter((e) => e.madeOn.startsWith(y)).map((e) => e.madeOn.slice(0, 7)))].sort().reverse()[0] ?? null;
    pickMonth(m);
  };
  function pickMonth(m: string | null) {
    setPicked(true);
    setYear(m ? m.slice(0, 4) : year);
    setMonth(m);
    const newest = m ? visible.filter((e) => e.madeOn.startsWith(m)).reduce<string | null>((a, e) => (!a || e.madeOn > a ? e.madeOn : a), null) : null;
    setWeek(newest ? periodFor("WEEKLY", newest)!.from : m ? periodFor("WEEKLY", `${m}-01`)!.from : null);
    setDaySel(newest);
  }
  const pickWeek = (from: string, shownFrom: string, shownTo: string) => {
    setPicked(true);
    setYear(year);
    setMonth(month);
    setWeek(from);
    const newest = visible.filter((e) => e.madeOn >= shownFrom && e.madeOn <= shownTo).reduce<string | null>((a, e) => (!a || e.madeOn > a ? e.madeOn : a), null);
    setDaySel(newest);
  };

  // ---- export ----------------------------------------------------------------
  const [kind, setKind] = useState<ExportKind>("WEEKLY");
  const [from, setFrom] = useState(() => shift(new Date().toISOString().slice(0, 10), -42));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [withLogo, setWithLogo] = useState(admin ? clients.length > 0 : Boolean(ownClientName));
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [withSources, setWithSources] = useState(true);
  // Admin: colours, font and text size for this one download, over the default.
  const [ownLook, setOwnLook] = useState(false);
  const [look, setLook] = useState<ReportStyle>(defaultLook);
  // Admin: logos for this one download ("" = as usual; see `LogoChoices`).
  const [logoLibrary, setLogoLibrary] = useState<ReportLogoInfo[]>(initialLogos);
  const [harekarLogo, setHarekarLogo] = useState("");
  const [clientLogo, setClientLogo] = useState("");
  const anchor = day ?? openWeek?.shownFrom ?? (month ? `${month}-01` : null);
  // A day may have several Daily reports: export the one picked, else the newest.
  const dailiesOfDay = dayReports.filter((e) => e.style === "DAILY");
  const [dailyPick, setDailyPick] = useState<string | null>(null);
  const dailyOfDay = dailiesOfDay.find((e) => e.id === dailyPick) ?? dailiesOfDay[0] ?? null;
  const period = kind === "DAY" ? null : kind === "CUSTOM" ? periodFor("CUSTOM", from, to) : anchor ? periodFor(kind, anchor) : null;
  const linksAllowed = kind === "DAY" || kind === "CUSTOM" ? (kind === "DAY" ? true : sourceLinks.CUSTOM) : sourceLinks[kind];
  const sourcesOn = withSources && linksAllowed;

  const exportUrl = (inline: boolean) => {
    const q = new URLSearchParams();
    if (!sourcesOn) q.set("sources", "0");
    if (admin && withLogo && clientId) q.set("client", clientId);
    if (!admin && !withLogo) q.set("logo", "0");
    if (inline) q.set("inline", "1");
    if (admin && ownLook && !sameStyle(look, defaultLook)) q.set("look", encodeLook(look));
    if (admin && harekarLogo) q.set("hlogo", harekarLogo);
    if (admin && clientLogo) q.set("clogo", clientLogo);
    if (kind === "DAY") {
      if (!dailyOfDay) return null;
      return `/api/${admin ? "admin" : "portal"}/reports/${dailyOfDay.id}/pdf?${q}`;
    }
    if (!period) return null;
    q.set("kind", kind);
    q.set("day", kind === "CUSTOM" ? period.from : (anchor ?? period.from));
    if (kind === "CUSTOM") q.set("to", period.to);
    return `/api/${admin ? "admin" : "portal"}/reports/export?${q}`;
  };
  const downloadUrl = exportUrl(false);
  const previewUrl = exportUrl(true);

  const options: { kind: ExportKind; title: string; sub: string; disabled?: boolean }[] = [
    ...(day ? [{ kind: "DAY" as const, title: fmt.dayShort(day), sub: t("export.dailyOnly"), disabled: !dailyOfDay }] : []),
    ...(anchor
      ? [
          { kind: "WEEKLY" as const, title: `${t("week")} · ${periodLabel(periodFor("WEEKLY", anchor)!)}`, sub: t("export.weekly") },
          { kind: "MONTHLY" as const, title: fmt.monthYear(anchor.slice(0, 7)), sub: t("export.monthly") },
          { kind: "SIXMONTH" as const, title: periodLabel(periodFor("SIXMONTH", anchor)!), sub: t("export.sixMonth") },
          { kind: "YEARLY" as const, title: anchor.slice(0, 4), sub: t("export.yearly") },
        ]
      : []),
    { kind: "CUSTOM", title: t("export.custom"), sub: t("export.fromTo") },
  ];
  const styleName: Record<ExportKind, [string, string]> = {
    DAY: [t("styles.daily"), t("styles.dailyNote")],
    WEEKLY: [t("styles.weekly"), t("styles.weeklyNote")],
    MONTHLY: [t("styles.monthly"), t("styles.monthlyNote")],
    SIXMONTH: [t("styles.sixMonth"), t("styles.sixMonthNote")],
    YEARLY: [t("styles.yearly"), t("styles.yearlyNote")],
    CUSTOM: [t("styles.custom"), t("styles.customNote")],
  };

  // ---- Short Summaries editor (admin) ------------------------------------------
  const [editingShort, setEditingShort] = useState<string | null>(null);
  const [makeFor, setMakeFor] = useState<string | null>(null);

  const crumb = [
    year,
    month ? fmt.month(month) : null,
    openWeek ? `${t("week")} ${weeks.indexOf(openWeek) + 1} (${Number(openWeek.shownFrom.slice(8))}–${Number(openWeek.shownTo.slice(8))})` : null,
    day ? fmt.dayLong(day) : null,
  ].filter(Boolean) as string[];

  const column = (label: string, children: ReactNode) => (
    <div className="border-bone/12 min-w-0 rounded-lg border bg-[#fbfaf6] p-2">
      <p className="text-gold-deep mb-2 px-1 text-[10px] font-semibold tracking-wider uppercase">{label}</p>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
  const cell = (active: boolean, empty: boolean, onClick: () => void, left: ReactNode, n: number) => (
    <button
      type="button"
      onClick={onClick}
      disabled={empty}
      aria-pressed={active}
      className={`${box} flex w-full cursor-pointer items-center justify-between gap-2 text-start ${
        active ? "border-gold bg-gold text-ink font-semibold" : empty ? "border-bone/10 text-bone/30 cursor-default bg-white" : "border-bone/16 text-bone hover:border-gold bg-white"
      }`}
    >
      <span className="truncate">{left}</span>
      {!empty && (
        <span className="flex items-center gap-1 tabular-nums">
          {n} <span aria-hidden>›</span>
        </span>
      )}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="space-y-2">
        <NewsFilters value={filters} onChange={setFilters} pins={pins} summary={t("reportsShown", { count: visible.length })} wide />
        <label className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-bone/60">{t("reportStyle")}</span>
          <select value={style} onChange={(e) => setStyle(e.target.value as "" | HistoryStyle)} className={control}>
            <option value="">{t("allStyles")}</option>
            <option value="DAILY">{t("styles.daily")}</option>
            <option value="SHORT">{t("styles.short")}</option>
          </select>
        </label>
      </div>

      {visible.length === 0 ? (
        <p className="text-bone/50 rounded-lg border border-dashed px-4 py-8 text-center text-sm">{entries.length === 0 ? t("empty") : v("newsFilters.noReports")}</p>
      ) : (
        <>
          {/* Breadcrumb */}
          <p className="text-bone/60 flex flex-wrap items-center gap-1.5 text-xs">
            {crumb.map((part, i) => (
              <span key={i} className={i === crumb.length - 1 ? "text-bone font-semibold" : ""}>
                {i > 0 && <span className="text-bone/35 me-1.5">›</span>}
                {part}
              </span>
            ))}
          </p>

          {/* Columns */}
          <div className="grid gap-2 md:grid-cols-[0.8fr_1fr_1fr_1fr_2.4fr]">
            {column(
              t("year"),
              years.map((y) => <div key={y}>{cell(y === year, false, () => pickYear(y), y, count((e) => e.madeOn.startsWith(y)))}</div>),
            )}
            {column(
              t("month"),
              months.map((m) => <div key={m}>{cell(m === month, false, () => pickMonth(m), fmt.month(m), count((e) => e.madeOn.startsWith(m)))}</div>),
            )}
            {column(
              t("week"),
              weeks.map((w, i) => {
                const n = count((e) => e.madeOn >= w.shownFrom && e.madeOn <= w.shownTo);
                return (
                  <div key={w.from}>
                    {cell(w.from === week, n === 0, () => pickWeek(w.from, w.shownFrom, w.shownTo), `${t("wk")} ${i + 1}  ${Number(w.shownFrom.slice(8))}–${Number(w.shownTo.slice(8))}`, n)}
                  </div>
                );
              }),
            )}
            {column(
              t("day"),
              days.map((d) => {
                const n = count((e) => e.madeOn === d);
                return <div key={d}>{cell(d === day, n === 0, () => setDay(d), fmt.dayShort(d), n)}</div>;
              }),
            )}
            {column(
              day ? `${t("reports")} · ${fmt.dayLong(day)}` : t("reports"),
              <>
                {dayReports.length === 0 && <p className="text-bone/45 px-1 py-3 text-xs">{t("noReportsThatDay")}</p>}
                {dayReports.map((e) => (
                  <div
                    key={e.id}
                    className={`rounded-lg border bg-white p-2.5 ${e.dateByHand ? "border-status-critical/60" : "border-bone/14"}`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] ${e.style === "DAILY" ? "bg-[#dbe5f1] text-[#1f3864]" : "bg-[#f3e6c4] text-[#5b4a1e]"}`}
                      >
                        {e.style === "DAILY" ? t("styles.daily") : t("styles.short")}
                        {e.clientName ? ` · ${e.clientName}` : ""}
                      </span>
                      <span className="text-bone/50 text-[11px]">{t("items", { count: e.itemCount })}</span>
                    </div>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-[11px]">
                      <dt className="text-bone/55">{t("reportDate")}</dt>
                      <dd className="text-bone font-semibold">
                        {fmt.full(e.reportDate)}
                        {e.dateByHand && <span className="text-status-critical font-normal"> ({t("changedByHand")})</span>}
                      </dd>
                      <dt className="text-bone/55">{t("madeOn")}</dt>
                      <dd className="text-bone">
                        {fmt.short(e.madeOn)}
                        {e.madeAt && <span className="text-bone/60"> · {e.madeAt}</span>}
                      </dd>
                    </dl>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {e.style === "DAILY" ? (
                        <>
                          <a className={btn} href={`/api/${admin ? "admin" : "portal"}/reports/${e.id}/pdf`}>
                            {t("pdfWithSources")}
                          </a>
                          <a className={btn} href={`/api/${admin ? "admin" : "portal"}/reports/${e.id}/pdf?sources=0`}>
                            {t("pdfWithoutSources")}
                          </a>
                          {admin && (
                            <>
                              <button type="button" className={btn} onClick={() => setMakeFor(makeFor === e.id ? null : e.id)}>
                                {t("makeShort")}
                              </button>
                              <button type="button" className={btn} onClick={() => onEditDaily?.(e.id)}>
                                {t("edit")}
                              </button>
                              <button
                                type="button"
                                className={btnDanger}
                                disabled={pending}
                                onClick={() => {
                                  if (window.confirm(t("deleteConfirm"))) onDeleteDaily?.(e.id);
                                }}
                              >
                                {t("delete")}
                              </button>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          <a className={btn} href={`/api/${admin ? "admin" : "portal"}/short-summaries/${e.id}/pdf`}>
                            {t("pdfWithoutSources")}
                          </a>
                          {admin && (
                            <>
                              <button type="button" className={btn} onClick={() => setEditingShort(editingShort === e.id ? null : e.id)}>
                                {t("edit")}
                              </button>
                              <button
                                type="button"
                                className={btnDanger}
                                disabled={pending}
                                onClick={() => {
                                  if (window.confirm(t("deleteConfirm"))) start(async () => {
                                    await deleteShortSummary(e.id);
                                    router.refresh();
                                  });
                                }}
                              >
                                {t("delete")}
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                    {admin && makeFor === e.id && (
                      <MakeShortSummaries
                        clients={clients}
                        onMake={(cid) =>
                          start(async () => {
                            const made = await createShortSummary(e.id, cid || null);
                            setMakeFor(null);
                            if (made) setEditingShort(made.id);
                            router.refresh();
                          })
                        }
                        pending={pending}
                      />
                    )}
                    {admin && e.style === "DAILY" && dailyExtras?.(e.id)}
                    {admin && editingShort === e.id && (
                      <ShortSummaryEditor id={e.id} clients={clients} onDone={() => { setEditingShort(null); router.refresh(); }} />
                    )}
                  </div>
                ))}
                {dayReports.some((e) => e.dateByHand) && day && (
                  <p className="bg-status-critical/8 text-status-critical rounded-md px-2.5 py-2 text-[11px] leading-relaxed">
                    {t("filedNote", { day: fmt.short(day) })}
                  </p>
                )}
                {/* Short Summaries made just now open in their editor even before the list refreshes. */}
                {admin && editingShort && !dayReports.some((e) => e.id === editingShort) && (
                  <ShortSummaryEditor id={editingShort} clients={clients} onDone={() => { setEditingShort(null); router.refresh(); }} />
                )}
              </>,
            )}
          </div>
        </>
      )}

      {/* Export */}
      <section className="border-gold/40 space-y-4 rounded-xl border bg-[#fbfaf6] p-4">
        <div>
          <h3 className="text-bone text-sm font-semibold">{t("export.title")}</h3>
          <p className="text-bone/55 text-[11px]">{t("export.intro")}</p>
        </div>

        <div>
          <p className="text-gold-deep mb-1.5 text-[11px] font-semibold">1 · {t("export.what")}</p>
          <div className="flex flex-wrap gap-2">
            {options.map((o) => (
              <button
                key={o.kind}
                type="button"
                disabled={o.disabled}
                onClick={() => setKind(o.kind)}
                aria-pressed={kind === o.kind}
                className={`${box} min-w-32 cursor-pointer text-start disabled:cursor-not-allowed disabled:opacity-40 ${
                  kind === o.kind ? "border-gold bg-gold text-ink" : `border-bone/16 bg-white text-bone hover:border-gold ${o.kind === "CUSTOM" ? "border-dashed" : ""}`
                }`}
              >
                <span className="block text-[12px] font-semibold">{o.title}</span>
                <span className="block text-[10px] opacity-70">{o.sub}</span>
              </button>
            ))}
            {kind === "CUSTOM" && (
              <div className="flex flex-wrap items-end gap-2">
                <label className="block text-[11px]">
                  <span className="text-bone/60 mb-0.5 block">{t("export.from")}</span>
                  <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={control} />
                </label>
                <label className="block text-[11px]">
                  <span className="text-bone/60 mb-0.5 block">{t("export.to")}</span>
                  <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={control} />
                </label>
              </div>
            )}
          </div>
          {kind === "DAY" && !dailyOfDay && <p className="text-status-critical mt-1 text-[11px]">{t("export.noDaily")}</p>}
          {kind === "DAY" && dailiesOfDay.length > 1 && (
            <label className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-bone/60">{t("export.whichDaily")}</span>
              <select value={dailyOfDay?.id ?? ""} onChange={(e) => setDailyPick(e.target.value)} className={control}>
                {dailiesOfDay.map((e) => (
                  <option key={e.id} value={e.id}>
                    {fmt.full(e.reportDate)} · {e.madeAt} · {t("items", { count: e.itemCount })}
                  </option>
                ))}
              </select>
            </label>
          )}
          {kind === "CUSTOM" && !period && <p className="text-status-critical mt-1 text-[11px]">{t("export.badDates")}</p>}
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_1.6fr_1.2fr]">
          <div>
            <p className="text-gold-deep mb-1.5 text-[11px] font-semibold">2 · {t("export.style")}</p>
            <div className="border-bone/20 rounded-md border bg-white px-3 py-2">
              <p className="text-bone text-sm font-semibold">{styleName[kind][0]}</p>
              <p className="text-bone/50 text-[10px]">{styleName[kind][1]}</p>
              {period && <p className="text-bone/60 mt-0.5 text-[10px]">{periodLabel(period)}</p>}
            </div>
          </div>
          <div>
            <p className="text-gold-deep mb-1.5 text-[11px] font-semibold">3 · {t("export.options")}</p>
            <div className="flex flex-wrap gap-2">
              {(admin ? clients.length > 0 : Boolean(ownClientName)) && (
                <div className="border-bone/16 flex items-center gap-2 rounded-md border bg-white px-2.5 py-1.5 text-xs">
                  <Toggle on={withLogo} onChange={setWithLogo} label={t("export.clientLogo")} />
                  {admin ? (
                    <select value={clientId} onChange={(e) => setClientId(e.target.value)} disabled={!withLogo} className={`${control} min-h-8`}>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-bone/70">{ownClientName}</span>
                  )}
                </div>
              )}
              <div className="border-bone/16 flex items-center gap-2 rounded-md border bg-white px-2.5 py-1.5 text-xs">
                <Toggle on={sourcesOn} onChange={setWithSources} label={t("export.withSources")} disabled={!linksAllowed} />
              </div>
              {admin && <OwnLookToggle on={ownLook} onChange={setOwnLook} />}
            </div>
            {!linksAllowed && <p className="text-bone/50 mt-1 text-[10px]">{t("export.noLinksHere")}</p>}
          </div>
          <div>
            <p className="text-gold-deep mb-1.5 text-[11px] font-semibold">4 · {t("export.check")}</p>
            <div className="flex flex-wrap gap-2">
              {previewUrl ? (
                <a href={previewUrl} target="_blank" rel="noreferrer" className="border-bone/26 text-bone hover:border-gold inline-flex min-h-10 items-center rounded-md border bg-white px-3 text-xs">
                  {t("export.preview")}
                </a>
              ) : null}
              {admin && kind !== "DAY" && period && (
                <a
                  href={`/${locale}/admin/sources/period?${new URLSearchParams({ kind, from: period.from, to: period.to, ...(withLogo && clientId ? { client: clientId } : {}) })}`}
                  className="border-gold/60 text-gold-deep hover:bg-gold hover:text-ink inline-flex min-h-10 items-center rounded-md border bg-white px-3 text-xs font-semibold"
                >
                  {t("export.openEditor")}
                </a>
              )}
              {admin && kind === "DAY" && dailyOfDay && (
                <button type="button" onClick={() => onEditDaily?.(dailyOfDay.id)} className="border-bone/26 text-bone hover:border-gold inline-flex min-h-10 cursor-pointer items-center rounded-md border bg-white px-3 text-xs">
                  {t("edit")}
                </button>
              )}
              {downloadUrl ? (
                <a href={downloadUrl} className="bg-gold text-ink hover:bg-gold-bright inline-flex min-h-10 items-center rounded-md px-4 text-xs font-semibold">
                  {t("export.download")}
                </a>
              ) : (
                <span className="bg-gold/40 text-ink/60 inline-flex min-h-10 items-center rounded-md px-4 text-xs font-semibold">{t("export.download")}</span>
              )}
            </div>
            {admin && kind !== "DAY" && <p className="text-bone/50 mt-1 text-[10px]">{t("export.editHint")}</p>}
          </div>
        </div>

        {admin && (
          <div className="border-bone/14 rounded-md border bg-white p-3">
            <LogoChoices
              logos={logoLibrary}
              onLogosChange={setLogoLibrary}
              harekar={harekarLogo}
              client={clientLogo}
              onHarekar={setHarekarLogo}
              onClient={setClientLogo}
            />
          </div>
        )}

        {admin && ownLook && (
          <div className="border-gold/40 rounded-md border border-dashed bg-[#fffdf6] p-3">
            <ReportLookEditor value={look} onChange={setLook} />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="bg-status-critical/8 text-status-critical rounded-md px-2.5 py-1.5 text-[11px] font-semibold">{t("export.dailyOnlyNote")}</p>
          <p className="text-bone/45 text-[11px]">{t("export.same")}</p>
        </div>
      </section>
    </div>
  );
}

/** Admin only (admin messages): turns on "own look for this download". */
function OwnLookToggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  const t = useTranslations("admin.reports.look");
  return (
    <div className="border-bone/16 flex items-center gap-2 rounded-md border bg-white px-2.5 py-1.5 text-xs" title={t("ownLookHint")}>
      <Toggle on={on} onChange={onChange} label={t("ownLook")} />
    </div>
  );
}

function Toggle({ on, onChange, label, disabled = false }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={`flex items-center gap-2 ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
      <span className={`relative inline-block h-5 w-9 rounded-full transition-colors ${on ? "bg-status-clear" : "bg-bone/25"}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "start-[18px]" : "start-0.5"}`} />
      </span>
      <input type="checkbox" className="sr-only" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="font-semibold">{label}</span>
    </label>
  );
}

function MakeShortSummaries({ clients, onMake, pending }: { clients: { id: string; name: string }[]; onMake: (clientId: string) => void; pending: boolean }) {
  const t = useTranslations("reportVocab.history");
  const [clientId, setClientId] = useState("");
  return (
    <div className="border-bone/12 mt-2 flex flex-wrap items-center gap-2 rounded-md border bg-[#fbfaf6] p-2 text-[11px]">
      <span className="text-bone/70">{t("makeShortFor")}</span>
      <select value={clientId} onChange={(e) => setClientId(e.target.value)} className={`${control} min-h-8`}>
        <option value="">{t("noClient")}</option>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <button type="button" disabled={pending} onClick={() => onMake(clientId)} className={btn}>
        {t("make")}
      </button>
    </div>
  );
}

function ShortSummaryEditor({ id, clients, onDone }: { id: string; clients: { id: string; name: string }[]; onDone: () => void }) {
  const t = useTranslations("reportVocab.history");
  const v = useTranslations("reportVocab");
  const [edit, setEdit] = useState<ShortSummaryEdit | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    loadShortSummary(id).then((data) => {
      if (live) setEdit(data);
    });
    return () => {
      live = false;
    };
  }, [id]);

  if (!edit) return <p className="text-bone/50 mt-2 text-[11px]">{t("loading")}</p>;
  const set = (patch: Partial<ShortSummaryEdit>) => setEdit({ ...edit, ...patch });
  const setBullet = (key: string, patch: Partial<ShortSummaryEdit["bullets"][number]>) =>
    set({ bullets: edit.bullets.map((b) => (b.key === key ? { ...b, ...patch } : b)) });

  return (
    <div className="border-gold/50 mt-2 space-y-2 rounded-md border bg-[#fbfaf6] p-2.5 text-[11px]">
      <div className="flex flex-wrap gap-2">
        <label>
          <span className="text-bone/60 mb-0.5 block">{t("reportDate")}</span>
          <input type="date" value={edit.date} onChange={(e) => set({ date: e.target.value })} className={control} />
        </label>
        <label>
          <span className="text-bone/60 mb-0.5 block">{t("client")}</span>
          <select value={edit.clientId ?? ""} onChange={(e) => set({ clientId: e.target.value || null })} className={control}>
            <option value="">{t("noClient")}</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {(["kurdistanThreat", "iraqThreat"] as const).map((field) => (
          <label key={field}>
            <span className="text-bone/60 mb-0.5 block">{t(field)}</span>
            <select value={edit[field]} onChange={(e) => set({ [field]: e.target.value as ThreatLevel })} className={control}>
              {THREAT_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {v(`threatLevels.${l}`)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <ul className="space-y-1.5">
        {edit.bullets.map((b) => (
          <li key={b.key} className="flex items-start gap-1.5">
            <select value={b.region} onChange={(e) => setBullet(b.key, { region: e.target.value as Region })} className={`${control} min-h-8 w-28 shrink-0`}>
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {v(`regions.${r}`)}
                </option>
              ))}
            </select>
            <textarea
              value={b.text}
              onChange={(e) => setBullet(b.key, { text: e.target.value })}
              rows={2}
              dir="auto"
              className={`${control} min-h-12 flex-1 py-1.5 leading-relaxed`}
            />
            <button type="button" onClick={() => set({ bullets: edit.bullets.filter((x) => x.key !== b.key) })} className="text-bone/40 hover:text-status-critical mt-1 cursor-pointer px-1" aria-label={t("removeBullet")}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={btn} onClick={() => set({ bullets: [...edit.bullets, { key: `new-${Date.now()}`, region: "KURDISTAN", text: "" }] })}>
        + {t("addBullet")}
      </button>
      {failed && <p className="text-status-critical">{t("saveFailed")}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const result = await saveShortSummary(edit);
              if (result.status === "ok") onDone();
              else setFailed(true);
            })
          }
          className="bg-gold text-ink hover:bg-gold-bright inline-flex min-h-8 cursor-pointer items-center rounded-md px-3 text-[11px] font-semibold disabled:opacity-40"
        >
          {t("save")}
        </button>
        <button type="button" onClick={onDone} className={btn}>
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}
