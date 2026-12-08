"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { blankSiteContent } from "@/lib/site-content";
import { normalizePlace, officesOf, slugify, type SiteOffice } from "@/lib/site-offices";

async function assertAdmin() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { isAdmin: true } });
  if (!user?.isAdmin) throw new Error("Not authorised");
}

/** `reason` is a key under `admin.offices.errors`; `office` names the row it is about. */
export type OfficesResult = { status: "ok" } | { status: "error"; reason: "name" | "place" | "shortLink" | "failed"; office?: string };

/** Saves the whole list of offices (admin › Offices), in the order given. */
export async function saveOffices(list: SiteOffice[]): Promise<OfficesResult> {
  await assertAdmin();
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const clean: SiteOffice[] = [];
  for (const [i, o] of (Array.isArray(list) ? list : []).slice(0, 30).entries()) {
    const nameEn = text(o?.nameEn, 80);
    const place = normalizePlace(text(o?.place, 300));
    const label = nameEn || `#${i + 1}`;
    if (!nameEn) return { status: "error", reason: "name", office: label };
    if (!place) return { status: "error", reason: "place", office: label };
    if (/^https?:\/\//i.test(place)) return { status: "error", reason: "shortLink", office: label };
    clean.push({
      id: slugify(text(o?.id, 40)) || slugify(nameEn),
      nameEn,
      nameAr: text(o?.nameAr, 80),
      nameKu: text(o?.nameKu, 80),
      place,
      show: o?.show !== false,
    });
  }
  // Ids stay unique (they are link targets).
  const offices = officesOf({ offices: clean });

  try {
    const data = { offices };
    await prisma.siteContent.upsert({
      where: { id: "site" },
      create: { id: "site", ...blankSiteContent(), ...data } as never,
      update: data as never,
    });
  } catch (error) {
    console.error("Failed to save offices", error);
    return { status: "error", reason: "failed" };
  }
  revalidatePath("/", "layout");
  return { status: "ok" };
}
