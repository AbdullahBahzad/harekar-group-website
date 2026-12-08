import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireAdmin } from "@/lib/admin";
import { getSiteContent } from "@/lib/site-content";
import { officesOf } from "@/lib/site-offices";
import OfficesConsole from "@/components/admin/OfficesConsole";

export default async function OfficesStation({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireAdmin();
  const t = await getTranslations({ locale, namespace: "admin.offices" });

  return (
    <>
      <header className="mb-6">
        <h1 className="font-display text-bone text-3xl font-light">{t("title")}</h1>
        <p className="text-bone/55 mt-2 max-w-3xl text-sm leading-relaxed">{t("intro")}</p>
      </header>
      <OfficesConsole initial={officesOf(await getSiteContent())} />
    </>
  );
}
