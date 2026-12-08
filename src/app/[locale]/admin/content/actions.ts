"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { blankSiteContent } from "@/lib/site-content";

async function assertAdmin(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true },
  });
  if (!user?.isAdmin) throw new Error("Not authorised");

  return session.user.id;
}

/**
 * Every English/Arabic/Kurdish text field on `SiteContent`, named by its
 * shared prefix (`"heroTitle"` covers `heroTitleEn`/`Ar`/`Ku`). Listed once
 * here rather than spelled out per field in `readSiteContent`.
 *
 * Not exported, and neither is `VALUE_FIELDS`: a "use server" file may only
 * export async functions. Next checks that when the module loads, so exporting
 * anything else makes every action on the page throw before it runs.
 */
const TRIPLET_FIELDS = [
  "heroEyebrow",
  "heroTitle",
  "heroSubtitle",
  "aboutEyebrow",
  "aboutTitle",
  "aboutBody1",
  "aboutBody2",
  "aboutBody3",
  "missionTitle",
  "missionBody",
  "visionTitle",
  "visionBody",
  "teamEyebrow",
  "teamTitle",
  "teamSubtitle",
  "factsEyebrow",
  "factsTitle",
  "factsTitleHighlight",
  "factsIntro",
  "factsMore",
  "footerTagline",
  "faqEyebrow",
  "faqTitle",
  "faqSubtitle",
  "faqCtaTitle",
  "faqCtaBody",
  "contactEyebrow",
  "contactTitle",
  "contactSubtitle",
  "careersEyebrow",
  "careersTitle",
  "proEyebrow",
  "proTitle",
  "proSubtitle",
  "planMonthlyName",
  "planMonthlyPeriod",
  "planMonthlyBlurb",
  "planYearlyName",
  "planYearlyPeriod",
  "planYearlyBlurb",
] as const;

/** Plain (not per-language) fields — none since the old stats strip became the numbers list. */
const VALUE_FIELDS = [] as const;

/** The numbers list posted as JSON: each figure, its label in three languages and whether it shows. */
function readStats(formData: FormData) {
  try {
    const raw = JSON.parse(String(formData.get("stats") ?? "null"));
    if (!Array.isArray(raw)) return undefined;
    const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    return raw.slice(0, 40).map((s) => ({
      value: text(s?.value, 20),
      labelEn: text(s?.labelEn, 120),
      labelAr: text(s?.labelAr, 120),
      labelKu: text(s?.labelKu, 120),
      show: s?.show !== false,
    }));
  } catch {
    return undefined;
  }
}

/** Show/hide switches: a ticked checkbox posts "on". */
const SWITCH_FIELDS = ["showMissionVision", "showTeam", "showTeamHeading"] as const;

/** Sections with a "Show this section" switch kept in `hidden` (Mission & Vision and Team have their own above). */
// Plans have no section switch: their cards are where people buy, so only their texts can be hidden.
const SECTION_KEYS = ["hero", "about", "stats", "footer", "faq", "careers", "contact", "pro"] as const;

function readSiteContent(formData: FormData): Record<string, string | boolean | string[] | null> {
  const data: Record<string, string | boolean | string[] | null> = {};
  for (const field of SWITCH_FIELDS) data[field] = formData.get(field) === "on";

  // Everything unticked: each field's "Show" box posts `show:<field>`, each section's `show:section:<name>`.
  const hidden: string[] = [];
  for (const key of [...TRIPLET_FIELDS, ...VALUE_FIELDS, ...SECTION_KEYS.map((s) => `section:${s}`)]) {
    if (formData.get(`show:${key}`) !== "on") hidden.push(key);
  }

  for (const field of TRIPLET_FIELDS) {
    // Every field is optional: left empty, the site shows its built-in text.
    data[`${field}En`] = String(formData.get(`${field}En`) ?? "").trim();

    const ar = String(formData.get(`${field}Ar`) ?? "").trim();
    const ku = String(formData.get(`${field}Ku`) ?? "").trim();
    data[`${field}Ar`] = ar || null;
    data[`${field}Ku`] = ku || null;
  }

  for (const field of VALUE_FIELDS) {
    data[field] = String(formData.get(field) ?? "").trim();
  }

  data.hidden = hidden;
  const stats = readStats(formData);
  if (stats) (data as Record<string, unknown>).stats = stats;
  return data;
}

/*
 * The public pages that read `SiteContent` — the home page (hero, about,
 * footer via the layout) plus every standalone page with its own intro.
 */
function revalidateSiteContent() {
  revalidatePath("/[locale]/admin/content", "page");
  revalidatePath("/[locale]/(site)", "layout");
  revalidatePath("/[locale]/(site)/faq", "page");
  revalidatePath("/[locale]/(site)/careers", "page");
  revalidatePath("/[locale]/(site)/contact", "page");
  revalidatePath("/[locale]/(site)/pro", "page");
  revalidatePath("/[locale]/(site)/about", "page");
  // The dashboard reports whether site content is console-controlled yet.
  revalidatePath("/[locale]/admin", "page");
}

/**
 * The whole page-copy form saves as one row. There is exactly one hero, one
 * mission, one footer tagline — a single upsert on the fixed `"site"` id
 * either creates the row on the first save or overwrites it wholesale on
 * every one after, which matches how the console's one editor screen edits
 * it: as one document, not a hundred independent fields.
 */
export async function saveSiteContent(formData: FormData) {
  await assertAdmin();
  const data = readSiteContent(formData);
  // Keep the section switches that belong to admin › All texts.
  const own = new Set([...TRIPLET_FIELDS, ...VALUE_FIELDS, ...SECTION_KEYS.map((s) => `section:${s}`)] as string[]);
  const saved = await prisma.siteContent.findUnique({ where: { id: "site" }, select: { hidden: true } });
  data.hidden = [...(data.hidden as string[]), ...(saved?.hidden ?? []).filter((k) => !own.has(k))];

  await prisma.siteContent.upsert({
    where: { id: "site" },
    // A first save fills every required column it does not post with blanks.
    create: { id: "site", ...blankSiteContent(), ...data } as never,
    update: data as never,
  });

  revalidateSiteContent();
}
