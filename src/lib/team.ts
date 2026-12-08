import { prisma } from "@/lib/prisma";
import type { Locale } from "@/i18n/routing";
import { TEAM_SEED } from "@/data/team-seed";

export type PublicTeamMember = {
  id: string;
  name: string;
  title: string;
  /** Paragraphs; a paragraph with `question` set is a question and its answer. */
  bio: { question: string | null; text: string }[];
  photo: string | null;
  lead: boolean;
};

const suffix: Record<Locale, "En" | "Ar" | "Ku"> = { en: "En", ar: "Ar", ckb: "Ku" };

/** Splits a stored text into paragraphs; a first line ending in "?" (or "؟") is the question. */
export function splitBio(text: string | null | undefined): PublicTeamMember["bio"] {
  return (text ?? "")
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const [first, ...rest] = block.split("\n");
      return /[?؟]\s*$/.test(first) && rest.length > 0
        ? { question: first.trim(), text: rest.join(" ").trim() }
        : { question: null, text: block.replace(/\n/g, " ") };
    });
}

type Texts = Record<`${"name" | "title" | "bio"}${"En" | "Ar" | "Ku"}`, string | null>;
const text = (row: Texts, field: "name" | "title" | "bio", locale: Locale) =>
  row[`${field}${suffix[locale]}`]?.trim() || row[`${field}En`]?.trim() || "";

/**
 * The published team for a language, lead first then in order. Until the
 * admin's Team station holds anyone (or if the database cannot be read), the
 * team as published on harekargroup.com is shown, so the page is never empty.
 */
export async function getPublishedTeam(locale: Locale): Promise<PublicTeamMember[]> {
  try {
    const count = await prisma.teamMember.count();
    if (count > 0) {
      const rows = await prisma.teamMember.findMany({
        where: { published: true },
        orderBy: [{ lead: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true, nameEn: true, nameAr: true, nameKu: true, titleEn: true, titleAr: true, titleKu: true,
          bioEn: true, bioAr: true, bioKu: true, photoType: true, lead: true, updatedAt: true,
        },
      });
      return rows.map((row) => ({
        id: row.id,
        name: text(row, "name", locale),
        title: text(row, "title", locale),
        bio: splitBio(text(row, "bio", locale)),
        photo: row.photoType ? `/api/team/${row.id}/photo?v=${row.updatedAt.getTime()}` : null,
        lead: row.lead,
      }));
    }
  } catch (error) {
    console.error("Could not read the team; showing the published team instead", error);
  }
  return TEAM_SEED.map((m, i) => ({
    id: `seed-${i}`,
    name: text(m, "name", locale),
    title: text(m, "title", locale),
    bio: splitBio(text(m, "bio", locale)),
    photo: `/team/${m.photo}.png`,
    lead: m.lead,
  }));
}
