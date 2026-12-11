"use server";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { TEAM_SEED } from "@/data/team-seed";

/**
 * The Team station: each member's name, title and text in three languages,
 * their photo, order, and whether they are shown. Admins only.
 */
async function assertAdmin(): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { isAdmin: true } });
  if (!user?.isAdmin) throw new Error("Not authorised");
}

const PHOTO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export type TeamResult = { status: "ok" } | { status: "error"; reason: "name" | "title" | "photoType" | "photoSize" | "failed" };

/**
 * The team is shown on the About page (moved there from /team on 8 Dec 2026).
 * That page is built ahead of time, so it must be rebuilt on every change —
 * refreshing only the old /team page left hidden people showing on About.
 */
function refresh() {
  revalidatePath("/[locale]/admin/team", "page");
  revalidatePath("/[locale]/(site)/about", "page");
  revalidatePath("/[locale]/(site)/team", "page");
}

/** Creates a member (no `id`) or updates one. An empty photo field keeps the photo; `removePhoto=1` clears it. */
export async function saveTeamMember(formData: FormData): Promise<TeamResult> {
  await assertAdmin();
  const field = (name: string, max: number) => {
    const value = String(formData.get(name) ?? "").trim().slice(0, max);
    return value || null;
  };
  const nameEn = field("nameEn", 120);
  const titleEn = field("titleEn", 160);
  if (!nameEn) return { status: "error", reason: "name" };
  if (!titleEn) return { status: "error", reason: "title" };

  let photo: { photoData: Uint8Array<ArrayBuffer> | null; photoType: string | null } | null = null;
  const file = formData.get("photo");
  if (file instanceof File && file.size > 0) {
    if (!PHOTO_TYPES.has(file.type)) return { status: "error", reason: "photoType" };
    if (file.size > MAX_PHOTO_BYTES) return { status: "error", reason: "photoSize" };
    photo = { photoData: new Uint8Array(await file.arrayBuffer()), photoType: file.type };
  } else if (formData.get("removePhoto") === "1") {
    photo = { photoData: null, photoType: null };
  }

  const data = {
    nameEn,
    nameAr: field("nameAr", 120),
    nameKu: field("nameKu", 120),
    titleEn,
    titleAr: field("titleAr", 160),
    titleKu: field("titleKu", 160),
    bioEn: field("bioEn", 8000),
    bioAr: field("bioAr", 8000),
    bioKu: field("bioKu", 8000),
    lead: formData.get("lead") === "on",
    published: formData.get("published") === "on",
    ...(photo ?? {}),
  };

  try {
    const id = String(formData.get("id") ?? "");
    // Only one lead (the chairman's message): choosing a new one releases the old.
    if (data.lead) await prisma.teamMember.updateMany({ where: { lead: true, ...(id ? { NOT: { id } } : {}) }, data: { lead: false } });
    if (id) await prisma.teamMember.update({ where: { id }, data });
    else {
      const last = await prisma.teamMember.aggregate({ _max: { sortOrder: true } });
      await prisma.teamMember.create({ data: { ...data, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
    }
  } catch (error) {
    console.error("Failed to save team member", error);
    return { status: "error", reason: "failed" };
  }
  refresh();
  return { status: "ok" };
}

export async function deleteTeamMember(id: string): Promise<void> {
  await assertAdmin();
  await prisma.teamMember.delete({ where: { id } }).catch(() => undefined);
  refresh();
}

/** Moves a member one place up (-1) or down (+1) in the order. */
export async function moveTeamMember(id: string, by: -1 | 1): Promise<void> {
  await assertAdmin();
  const all = await prisma.teamMember.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const i = all.findIndex((m) => m.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  await prisma.$transaction(all.map((m, k) => prisma.teamMember.update({ where: { id: m.id }, data: { sortOrder: k } })));
  refresh();
}

/** Fills an empty Team station with the team published on harekargroup.com, photos included. */
export async function importPublishedTeam(): Promise<{ created: number }> {
  await assertAdmin();
  if ((await prisma.teamMember.count()) > 0) return { created: 0 };
  let k = 0;
  for (const m of TEAM_SEED) {
    const bytes = await readFile(path.join(process.cwd(), "public", "team", `${m.photo}.png`)).catch(() => null);
    await prisma.teamMember.create({
      data: {
        nameEn: m.nameEn, nameAr: m.nameAr, nameKu: m.nameKu,
        titleEn: m.titleEn, titleAr: m.titleAr, titleKu: m.titleKu,
        bioEn: m.bioEn, bioAr: m.bioAr, bioKu: m.bioKu,
        lead: m.lead, published: true, sortOrder: k++,
        photoData: bytes ? new Uint8Array(bytes) : null,
        photoType: bytes ? "image/png" : null,
      },
    });
  }
  refresh();
  return { created: k };
}
