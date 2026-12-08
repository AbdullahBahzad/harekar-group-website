import en from "@/messages/en.json";
import ar from "@/messages/ar.json";
import ckb from "@/messages/ckb.json";
import { companyStats } from "@/data/company-stats";
import type { Locale } from "@/i18n/routing";

/**
 * The numbers on the home page's "Since 2008" section, as edited in Site
 * content: each figure, its label in three languages, and whether it shows.
 * Until they are saved once, the figures the company published (and their
 * labels from the message catalogues) are used.
 */
export type SiteStat = { value: string; labelEn: string; labelAr: string; labelKu: string; show: boolean };

type Items = Record<string, string>;
const items = (m: { stats: { items: Items } }) => m.stats.items;

export function defaultStats(): SiteStat[] {
  return companyStats.map((s) => ({
    value: String(s.value),
    labelEn: items(en)[s.id] ?? "",
    labelAr: items(ar)[s.id] ?? "",
    labelKu: items(ckb)[s.id] ?? "",
    show: true,
  }));
}

/** The saved list, or the published figures when nothing was saved. */
export function statsOf(row: { stats?: unknown } | null): SiteStat[] {
  const saved = row?.stats;
  if (!Array.isArray(saved)) return defaultStats();
  return saved
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
    .map((s) => ({
      value: typeof s.value === "string" ? s.value : String(s.value ?? ""),
      labelEn: typeof s.labelEn === "string" ? s.labelEn : "",
      labelAr: typeof s.labelAr === "string" ? s.labelAr : "",
      labelKu: typeof s.labelKu === "string" ? s.labelKu : "",
      show: s.show !== false,
    }));
}

const suffix: Record<Locale, "En" | "Ar" | "Ku"> = { en: "En", ar: "Ar", ckb: "Ku" };

/** The numbers to show, in a language: switched on, with a figure, label falling back to English. */
export function visibleStats(row: { stats?: unknown } | null, locale: Locale): { value: string; label: string }[] {
  return statsOf(row)
    .filter((s) => s.show && s.value.trim())
    .map((s) => ({ value: s.value.trim(), label: s[`label${suffix[locale]}`] || s.labelEn }));
}
