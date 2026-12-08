import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/prisma";
import TeamConsole, { type ConsoleTeamMember } from "@/components/admin/TeamConsole";

export default async function TeamStation({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireAdmin();
  const t = await getTranslations({ locale, namespace: "admin.team" });

  const rows = await prisma.teamMember
    .findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, nameEn: true, nameAr: true, nameKu: true, titleEn: true, titleAr: true, titleKu: true,
        bioEn: true, bioAr: true, bioKu: true, photoType: true, lead: true, published: true, updatedAt: true,
      },
    })
    .catch(() => []);
  const members: ConsoleTeamMember[] = rows.map(({ photoType, updatedAt, ...row }) => ({
    ...row,
    photo: photoType ? `/api/team/${row.id}/photo?v=${updatedAt.getTime()}` : null,
  }));

  return (
    <>
      <header className="mb-6">
        <h1 className="font-display text-bone text-3xl font-light">{t("title")}</h1>
        <p className="text-bone/55 mt-2 max-w-2xl text-sm leading-relaxed">{t("intro")}</p>
      </header>
      <TeamConsole members={members} />
    </>
  );
}
