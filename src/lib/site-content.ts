import { Prisma } from "@prisma/client";
import { logReadFallback, prisma } from "@/lib/prisma";
import type { Locale } from "@/i18n/routing";

type SiteContentRow = NonNullable<
  Awaited<ReturnType<typeof prisma.siteContent.findUnique>>
>;

/**
 * The singleton row of editable page copy, or null if it has never been
 * saved or the database is unreachable — callers fall back to the shipped
 * translations in that case, the same way the intelligence map falls back to
 * its static markers when its own table is empty.
 */
export async function getSiteContent(): Promise<SiteContentRow | null> {
  try {
    return await prisma.siteContent.findUnique({ where: { id: "site" } });
  } catch (error) {
    logReadFallback("static site content", error);
    return null;
  }
}

const suffix: Record<Locale, "En" | "Ar" | "Ku"> = {
  en: "En",
  ar: "Ar",
  ckb: "Ku",
};

/**
 * Resolves one field for the current locale: the row's own column for that
 * locale, falling back to its English column, falling back to whatever the
 * caller already has from the message catalogues.
 *
 * `field` is the column prefix (e.g. `"heroTitle"` for `heroTitleEn` /
 * `heroTitleAr` / `heroTitleKu`) — a plain string index rather than a typed
 * key, because the caller picks the field dynamically per section and typing
 * out every combination here would just restate the schema.
 */
export function pick(
  row: SiteContentRow | null,
  field: string,
  locale: Locale,
  fallback: string,
): string {
  if (!row) return fallback;
  // Switched off in Site content: nothing is shown for it.
  if (row.hidden?.includes(field)) return "";
  const values = row as unknown as Record<string, string | null>;
  return values[`${field}${suffix[locale]}`] || values[`${field}En`] || fallback;
}

/**
 * Whether a Site content switch is on: a field name, or "section:<name>" for
 * a whole section ("section:faq"). Everything is on until switched off.
 */
export function shown(row: SiteContentRow | null, key: string): boolean {
  return !row?.hidden?.includes(key);
}

/**
 * Blanks for every required text column, for the first save that creates the
 * row from a page that does not post them all (an empty column shows the
 * built-in text, see `pick`).
 */
export function blankSiteContent(): Record<string, string> {
  const model = Prisma.dmmf.datamodel.models.find((m) => m.name === "SiteContent");
  return Object.fromEntries(
    (model?.fields ?? [])
      .filter((f) => f.kind === "scalar" && f.type === "String" && f.isRequired && !f.hasDefaultValue && !f.isId)
      .map((f) => [f.name, ""]),
  );
}
