import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireAdmin } from "@/lib/admin";
import { getSiteContent } from "@/lib/site-content";
import { editableTexts, textOverridesOf, TEXT_SECTION_SWITCHES } from "@/lib/site-texts";
import TextsConsole from "@/components/admin/TextsConsole";

export default async function TextsStation({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireAdmin();
  const t = await getTranslations({ locale, namespace: "admin.texts" });

  const content = await getSiteContent();
  const hidden = content?.hidden ?? [];

  return (
    <>
      <header className="mb-6">
        <h1 className="font-display text-bone text-3xl font-light">{t("title")}</h1>
        <p className="text-bone/55 mt-2 max-w-3xl text-sm leading-relaxed">{t("intro")}</p>
      </header>
      <TextsConsole
        texts={editableTexts()}
        overrides={textOverridesOf(content)}
        sections={TEXT_SECTION_SWITCHES.map((name) => ({ name, shown: !hidden.includes(`section:${name}`) }))}
      />
    </>
  );
}
