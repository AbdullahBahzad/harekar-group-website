import en from "@/messages/en.json";
import ar from "@/messages/ar.json";
import ckb from "@/messages/ckb.json";

/**
 * "All texts" (admin): every text on the public website, editable in three
 * languages or hidden, saved as overrides on `SiteContent.texts` and merged
 * over the message catalogues for each request (src/i18n/request.ts).
 *
 * Only what differs from the shipped text is stored, so a later wording fix
 * in the catalogues still reaches every text nobody changed.
 */

export type TextOverride = { en?: string; ar?: string; ku?: string; hide?: boolean };
export type TextOverrides = Record<string, TextOverride>;

/** The public website's message groups, in the order the admin lists them. */
export const TEXT_GROUPS = [
  "nav",
  "cta",
  "hero",
  "capabilities",
  "services",
  "why",
  "clients",
  "feature",
  "showcase",
  "intelligence",
  "reports",
  "about",
  "careers",
  "faq",
  "contact",
  "pro",
  "footer",
  "brand",
  "error",
] as const;

/**
 * Texts edited elsewhere: in Site content (hero, About, Mission/Vision, Team
 * and FAQ headings, "Since 2008" …) or in their own stations (services, FAQ
 * questions, career benefits, the numbers). Listing them here too would give
 * one text two editors.
 */
export const SITE_CONTENT_KEYS: Record<string, string> = {
  heroEyebrow: "hero.eyebrow",
  heroTitle: "hero.title",
  heroSubtitle: "hero.subtitle",
  aboutEyebrow: "about.eyebrow",
  aboutTitle: "about.title",
  aboutBody1: "about.body.p1",
  aboutBody2: "about.body.p2",
  aboutBody3: "about.body.p3",
  missionTitle: "about.pillars.mission.title",
  missionBody: "about.pillars.mission.body",
  visionTitle: "about.pillars.vision.title",
  visionBody: "about.pillars.vision.body",
  teamEyebrow: "team.eyebrow",
  teamTitle: "team.title",
  teamSubtitle: "team.subtitle",
  factsEyebrow: "stats.since",
  factsTitle: "stats.title",
  factsTitleHighlight: "stats.titleHighlight",
  factsIntro: "facts.intro",
  factsMore: "facts.more",
  footerTagline: "footer.tagline",
  faqEyebrow: "faq.eyebrow",
  faqTitle: "faq.title",
  faqSubtitle: "faq.subtitle",
  faqCtaTitle: "faq.ctaTitle",
  faqCtaBody: "faq.ctaBody",
  contactEyebrow: "contact.eyebrow",
  contactTitle: "contact.title",
  contactSubtitle: "contact.subtitle",
  careersEyebrow: "careers.eyebrow",
  careersTitle: "careers.title",
  proEyebrow: "pro.eyebrow",
  proTitle: "pro.title",
  proSubtitle: "pro.subtitle",
  planMonthlyName: "pro.plans.monthly.name",
  planMonthlyPeriod: "pro.plans.monthly.period",
  planMonthlyBlurb: "pro.plans.monthly.blurb",
  planYearlyName: "pro.plans.yearly.name",
  planYearlyPeriod: "pro.plans.yearly.period",
  planYearlyBlurb: "pro.plans.yearly.blurb",
};

const OWN_STATION_PREFIXES = [
  "services.items.",
  "faq.items.",
  "careers.benefits.",
  "stats.items.",
  // Office names are edited in admin › Offices.
  ...["erbil", "duhok", "sulaymaniyah", "zakho"].map((id) => `contact.offices.${id}`),
];
const EDITED_IN_SITE_CONTENT = new Set(Object.values(SITE_CONTENT_KEYS));

type Tree = { [key: string]: unknown };

function flatten(node: unknown, path: string, out: Map<string, string>) {
  if (typeof node === "string") out.set(path, node);
  else if (node && typeof node === "object" && !Array.isArray(node)) {
    for (const [k, v] of Object.entries(node)) flatten(v, path ? `${path}.${k}` : k, out);
  }
}

const flat = (messages: Tree) => {
  const out = new Map<string, string>();
  for (const group of TEXT_GROUPS) flatten(messages[group], group, out);
  return out;
};

const DEFAULTS = { en: flat(en as Tree), ar: flat(ar as Tree), ku: flat(ckb as Tree) };

export type EditableText = { key: string; group: string; en: string; ar: string; ku: string };

/** Every editable text with its shipped wording in each language. */
export function editableTexts(): EditableText[] {
  const list: EditableText[] = [];
  for (const [key, value] of DEFAULTS.en) {
    if (EDITED_IN_SITE_CONTENT.has(key) || OWN_STATION_PREFIXES.some((p) => key.startsWith(p))) continue;
    list.push({ key, group: key.split(".")[0], en: value, ar: DEFAULTS.ar.get(key) ?? "", ku: DEFAULTS.ku.get(key) ?? "" });
  }
  return list;
}

export function isEditableText(key: string) {
  return DEFAULTS.en.has(key) && !EDITED_IN_SITE_CONTENT.has(key) && !OWN_STATION_PREFIXES.some((p) => key.startsWith(p));
}

/** The saved overrides, keeping only well-formed entries for texts that still exist. */
export function textOverridesOf(row: { texts?: unknown } | null): TextOverrides {
  const raw = row?.texts;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: TextOverrides = {};
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isEditableText(key) || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const entry: TextOverride = {};
    for (const lang of ["en", "ar", "ku"] as const) if (typeof o[lang] === "string") entry[lang] = o[lang] as string;
    if (o.hide === true) entry.hide = true;
    out[key] = entry;
  }
  return out;
}

const LANG = { en: "en", ar: "ar", ckb: "ku" } as const;

/**
 * The catalogue for one language with the overrides laid over it: a hidden
 * text becomes empty, a changed one its new wording. Returns a copy.
 */
export function applyTextOverrides<T extends Tree>(messages: T, overrides: TextOverrides, locale: string): T {
  const keys = Object.keys(overrides);
  if (keys.length === 0) return messages;
  const lang = LANG[locale as keyof typeof LANG] ?? "en";
  const copy = structuredClone(messages) as Tree;
  for (const key of keys) {
    const o = overrides[key];
    const value = o.hide ? "" : o[lang];
    if (value === undefined) continue;
    const parts = key.split(".");
    let node: Tree = copy;
    for (const part of parts.slice(0, -1)) {
      const next = node[part];
      if (!next || typeof next !== "object") {
        node = {};
        break;
      }
      node = next as Tree;
    }
    const last = parts[parts.length - 1];
    if (typeof node[last] === "string") node[last] = value;
  }
  return copy as T;
}

/**
 * Home and page sections that can be switched off as a whole from "All
 * texts". Kept in `SiteContent.hidden` as `section:<name>`, beside the
 * switches Site content already has.
 */
export const TEXT_SECTION_SWITCHES = [
  "capabilities",
  "why",
  "clientsHome",
  "intelligenceHome",
  "showcase",
  "contactHome",
] as const;
