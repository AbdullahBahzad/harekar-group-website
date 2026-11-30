"use client";

import { useState, useTransition } from "react";
import { cleanSavedStories } from "@/app/[locale]/admin/sources/actions";
import { useTranslations } from "next-intl";
import { PERIOD_KINDS, PERIOD_TITLE, periodFor, periodLabel, type PeriodKind } from "@/lib/report-periods";

const today = () => new Date().toISOString().slice(0, 10);

/**
 * History's export box: pick a week (Saturday to Friday), a month, a year or
 * custom dates, and download that period's report — made automatically from
 * the Daily Security Reports saved in it (Short Summaries are never
 * included). The client chosen above it adds their logo, area and emergency
 * numbers.
 */
export default function ReportExport({ clientId }: { clientId: string }) {
  const t = useTranslations("admin.reports.export");
  const [kind, setKind] = useState<PeriodKind>("WEEKLY");
  const [day, setDay] = useState(today);
  const [to, setTo] = useState(today);
  const [withSources, setWithSources] = useState(true);

  const period = periodFor(kind, day, kind === "CUSTOM" ? to : undefined);
  const params = new URLSearchParams({ kind, day });
  if (kind === "CUSTOM") params.set("to", to);
  if (clientId) params.set("client", clientId);
  if (!withSources) params.set("sources", "0");

  const control =
    "border-bone/16 text-bone focus:border-gold min-h-9 rounded-md border bg-white px-2 text-xs outline-none";

  return (
    <section className="border-gold/40 mt-4 space-y-3 rounded-xl border bg-[#fbfaf6] p-4">
      <div>
        <h3 className="text-bone text-sm font-semibold">{t("title")}</h3>
        <p className="text-bone/55 text-[11px]">{t("intro")}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {PERIOD_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            aria-pressed={kind === k}
            className={`min-h-9 cursor-pointer rounded-md border px-3 text-xs transition-colors ${
              kind === k ? "border-gold bg-gold text-ink" : "border-bone/20 text-bone/75 hover:border-gold bg-white"
            }`}
          >
            {t(`kinds.${k}`)}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="text-bone/60 mb-1 block text-[11px]">{kind === "CUSTOM" ? t("from") : t("anyDay")}</span>
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={control} />
        </label>
        {kind === "CUSTOM" && (
          <label className="block">
            <span className="text-bone/60 mb-1 block text-[11px]">{t("to")}</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={control} />
          </label>
        )}
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs">
          <input type="checkbox" checked={withSources} onChange={(e) => setWithSources(e.target.checked)} />
          {t("withSources")}
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <p className="text-bone text-xs">
          {period ? (
            <>
              <span className="font-semibold">{PERIOD_TITLE[kind]}</span> · {periodLabel(period)}
            </>
          ) : (
            <span className="text-status-critical">{t("badDates")}</span>
          )}
        </p>
        {period && (
          <a
            href={`/api/admin/reports/export?${params.toString()}`}
            className="bg-gold text-ink hover:bg-gold-bright ms-auto flex min-h-10 items-center rounded-md px-4 text-xs font-semibold transition-colors"
          >
            {t("download")}
          </a>
        )}
      </div>
      <p className="text-status-critical/80 text-[11px]">{t("dailyOnly")}</p>
      <CleanStories />
    </section>
  );
}

/** Cleans stories saved before the fetching fixes; see `clean-saved-events.ts`. */
function CleanStories() {
  const t = useTranslations("admin.reports.export");
  const [pending, start] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  return (
    <div className="border-bone/10 flex flex-wrap items-center gap-2 border-t pt-3">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              const { checked, changed } = await cleanSavedStories();
              setResult(t("cleaned", { checked, changed }));
            } catch {
              setResult(t("cleanFailed"));
            }
          })
        }
        className="border-bone/26 text-bone/75 hover:border-gold min-h-9 cursor-pointer rounded-md border bg-white px-3 text-xs disabled:opacity-40"
      >
        {pending ? t("cleaning") : t("clean")}
      </button>
      <span className="text-bone/50 text-[11px]">{result ?? t("cleanHint")}</span>
    </div>
  );
}
