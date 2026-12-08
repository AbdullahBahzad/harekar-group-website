"use server";

import { revalidatePath } from "next/cache";
import { parse } from "@formatjs/icu-messageformat-parser";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { blankSiteContent } from "@/lib/site-content";
import { editableTexts, TEXT_SECTION_SWITCHES, type TextOverrides } from "@/lib/site-texts";

async function assertAdmin() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { isAdmin: true } });
  if (!user?.isAdmin) throw new Error("Not authorised");
}

/** A text the site cannot show (an unclosed "{" …) keeps its shipped wording. */
function wellFormed(value: string) {
  try {
    parse(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Saves admin › All texts. Only what differs from the shipped wording is
 * kept; a box emptied goes back to the shipped wording. Returns the keys of
 * texts that were not saved because they could not be shown.
 */
export async function saveTexts(formData: FormData): Promise<{ rejected: string[] }> {
  await assertAdmin();
  const texts: TextOverrides = {};
  const rejected: string[] = [];

  for (const item of editableTexts()) {
    if (!formData.has(`t:${item.key}:en`)) continue; // not in this form
    const entry: TextOverrides[string] = {};
    for (const lang of ["en", "ar", "ku"] as const) {
      const value = String(formData.get(`t:${item.key}:${lang}`) ?? "").trim().slice(0, 4000);
      if (!value || value === item[lang]) continue;
      if (!wellFormed(value)) {
        rejected.push(item.key);
        continue;
      }
      entry[lang] = value;
    }
    if (formData.get(`hide:${item.key}`) === "on") entry.hide = true;
    if (Object.keys(entry).length) texts[item.key] = entry;
  }

  // The section switches on this page; other `hidden` entries belong to Site content.
  const ours = new Set(TEXT_SECTION_SWITCHES.map((s) => `section:${s}`));
  const row = await prisma.siteContent.findUnique({ where: { id: "site" }, select: { hidden: true } });
  const hidden = (row?.hidden ?? []).filter((k) => !ours.has(k));
  for (const s of TEXT_SECTION_SWITCHES) if (formData.get(`show:section:${s}`) !== "on") hidden.push(`section:${s}`);

  const data = { texts, hidden };
  await prisma.siteContent.upsert({
    where: { id: "site" },
    create: { id: "site", ...blankSiteContent(), ...data } as never,
    update: data as never,
  });

  revalidatePath("/", "layout");
  return { rejected };
}
