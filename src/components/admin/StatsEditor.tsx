"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { SiteStat } from "@/lib/site-stats";

const input = "border-bone/16 bg-white text-bone focus:border-gold w-full border px-2.5 py-1.5 text-sm outline-none transition-colors";
const small = "border-bone/26 text-bone/75 hover:border-gold min-h-8 cursor-pointer border bg-white px-2.5 text-xs disabled:opacity-40";

/**
 * The home page's numbers ("350 Static Guards" …), edited inside the Site
 * content form: each number, its label in three languages, shown or hidden,
 * moved up or down, removed or added. Posted with the form as `stats` (JSON).
 */
export default function StatsEditor({ initial }: { initial: SiteStat[] }) {
  const t = useTranslations("admin.content.statsList");
  const [stats, setStats] = useState<SiteStat[]>(initial);
  const set = (i: number, patch: Partial<SiteStat>) => setStats(stats.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const move = (i: number, by: number) => {
    const next = [...stats];
    const [item] = next.splice(i, 1);
    next.splice(i + by, 0, item);
    setStats(next);
  };

  return (
    <div className="space-y-2">
      <p className="text-bone/70 text-xs font-semibold">{t("title")}</p>
      <p className="text-bone/50 text-[11px]">{t("hint")}</p>
      <ul className="space-y-2">
        {stats.map((s, i) => (
          <li key={i} className={`border-bone/12 grid gap-2 border bg-white p-2.5 sm:grid-cols-[6rem_1fr_1fr_1fr_auto] ${s.show ? "" : "opacity-60"}`}>
            <label className="block">
              <span className="text-bone/55 mb-0.5 block text-[10px] uppercase">{t("number")}</span>
              <input value={s.value} onChange={(e) => set(i, { value: e.target.value })} dir="ltr" className={input} />
            </label>
            <label className="block">
              <span className="text-bone/55 mb-0.5 block text-[10px] uppercase">English</span>
              <input value={s.labelEn} onChange={(e) => set(i, { labelEn: e.target.value })} dir="ltr" className={input} />
            </label>
            <label className="block">
              <span className="text-bone/55 mb-0.5 block text-[10px] uppercase">العربية</span>
              <input value={s.labelAr} onChange={(e) => set(i, { labelAr: e.target.value })} dir="rtl" className={input} />
            </label>
            <label className="block">
              <span className="text-bone/55 mb-0.5 block text-[10px] uppercase">کوردی</span>
              <input value={s.labelKu} onChange={(e) => set(i, { labelKu: e.target.value })} dir="rtl" className={input} />
            </label>
            <div className="flex flex-wrap items-end gap-1.5">
              <label className="text-bone/70 flex min-h-8 cursor-pointer items-center gap-1.5 text-[11px]">
                <input type="checkbox" checked={s.show} onChange={(e) => set(i, { show: e.target.checked })} className="size-3.5" />
                {t("show")}
              </label>
              <button type="button" className={small} disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("up")}>↑</button>
              <button type="button" className={small} disabled={i === stats.length - 1} onClick={() => move(i, 1)} aria-label={t("down")}>↓</button>
              <button type="button" className={`${small} hover:text-status-critical`} onClick={() => setStats(stats.filter((_, k) => k !== i))} aria-label={t("remove")}>✕</button>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className={small} onClick={() => setStats([...stats, { value: "", labelEn: "", labelAr: "", labelKu: "", show: true }])}>
        + {t("add")}
      </button>
      <input type="hidden" name="stats" value={JSON.stringify(stats)} />
    </div>
  );
}
