import { placesOf } from "@/lib/report-geo";
import type { ReportCategory, ReportNewsItem } from "@/lib/report-shape";
import { CLASSIFICATION_LABEL, GOVERNORATE_LABEL } from "./report-labels";

/** Wording of the Command design (`command-document.tsx`), shared with the report editor. Client-safe. */

export const CATEGORY_WORD: Record<ReportCategory, string> = {
  SECURITY: "security",
  ECONOMIC: "economic",
  MINISTERIAL: "ministerial",
  GOVERNANCE_POLITICAL: "political",
  LOCAL_INTERNATIONAL: "local & international",
};

export const SEVERITY = { LOW: { label: "Low", color: "#2e7d32" }, MEDIUM: { label: "Medium", color: "#c77700" }, HIGH: { label: "High", color: "#c62828" } };
export const TREND = { RISING: "↑ Rising", STABLE: "→ Stable", EASING: "↓ Falling" } as const;

/** "Erbil, economic, border" — the brief's tag line. */
export function tagLine(item: ReportNewsItem): string {
  const place = placesOf(item)[0];
  const gov = place?.governorate ? GOVERNORATE_LABEL[place.governorate] : null;
  // "Erbil, Erbil" when the town and its governorate share a name: once is enough.
  const where = place?.area && gov && place.area.trim().toLowerCase() !== gov.toLowerCase() ? `${place.area}, ${gov}` : (place?.area ?? gov);
  const type = item.classification && item.classification !== "GENERAL" ? CLASSIFICATION_LABEL[item.classification] : null;
  return [where, item.category ? CATEGORY_WORD[item.category] : null, type?.toLowerCase()].filter(Boolean).join(", ");
}
