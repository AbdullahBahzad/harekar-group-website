import en from "@/messages/en.json";
import ar from "@/messages/ar.json";
import ckb from "@/messages/ckb.json";
import { offices as shippedOffices } from "@/data/offices";
import type { Locale } from "@/i18n/routing";
import { slugify } from "@/lib/office-place";

export { normalizePlace, slugify } from "@/lib/office-place";

/**
 * The offices on the contact map (admin › Offices): each one's name in three
 * languages, where its map points, and whether it shows. Saved on
 * `SiteContent.offices`; until then, the four offices the site shipped with.
 */
export type SiteOffice = {
  /** Used in links (`#contact-<id>`): letters, digits and dashes. */
  id: string;
  nameEn: string;
  nameAr: string;
  nameKu: string;
  /** What the map shows: a Google Maps place name, an address, or "lat,lng". */
  place: string;
  show: boolean;
};

type Names = Record<string, string>;
const names = (m: { contact: { offices: Names } }) => m.contact.offices;

/** The order of the company's own site, with Zakho last. */
const SHIPPED_ORDER = ["erbil", "duhok", "sulaymaniyah", "zakho"];

export function defaultOffices(): SiteOffice[] {
  return [...shippedOffices]
    .sort((a, b) => SHIPPED_ORDER.indexOf(a.id) - SHIPPED_ORDER.indexOf(b.id))
    .map((o) => ({
      id: o.id,
      nameEn: names(en)[o.id] ?? o.id,
      nameAr: names(ar)[o.id] ?? "",
      nameKu: names(ckb)[o.id] ?? "",
      place: o.mapQuery ?? `${o.coordinates[1]},${o.coordinates[0]}`,
      show: true,
    }));
}

/** The saved list, or the shipped offices when nothing was saved. */
export function officesOf(row: { offices?: unknown } | null): SiteOffice[] {
  const saved = row?.offices;
  if (!Array.isArray(saved)) return defaultOffices();
  const seen = new Set<string>();
  return saved
    .filter((o): o is Record<string, unknown> => Boolean(o) && typeof o === "object")
    .map((o) => {
      const text = (v: unknown) => (typeof v === "string" ? v : "");
      let id = slugify(text(o.id) || text(o.nameEn)) || "office";
      while (seen.has(id)) id = `${id}-2`;
      seen.add(id);
      return { id, nameEn: text(o.nameEn), nameAr: text(o.nameAr), nameKu: text(o.nameKu), place: text(o.place), show: o.show !== false };
    });
}

const suffix: Record<Locale, "En" | "Ar" | "Ku"> = { en: "En", ar: "Ar", ckb: "Ku" };

export type VisibleOffice = { id: string; name: string; place: string };

/** The offices to show, in a language: switched on, with a name and a place. */
export function visibleOffices(row: { offices?: unknown } | null, locale: Locale): VisibleOffice[] {
  return officesOf(row)
    .filter((o) => o.show && o.nameEn.trim() && o.place.trim())
    .map((o) => ({ id: o.id, name: o[`name${suffix[locale]}`] || o.nameEn, place: o.place }));
}
