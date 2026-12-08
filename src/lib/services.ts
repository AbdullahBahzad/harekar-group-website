import { getTranslations } from "next-intl/server";
import { logReadFallback, prisma } from "@/lib/prisma";
import { comingSoonServices, serviceGroups, type ServiceKey } from "@/data/services";
import { getSiteContent } from "@/lib/site-content";
import { visibleOffices } from "@/lib/site-offices";
import type { Locale } from "@/i18n/routing";

/** What both the orbit and the grid need to render one service. */
export type ResolvedService = {
  id: string;
  slug: string;
  group: string;
  title: string;
  description: string;
  /** Absolute path to the card image. */
  imageUrl: string;
  /** Every photo for the service's gallery: the card image first. */
  gallery: string[];
  /** Announced but not offered yet. */
  comingSoon: boolean;
  /** The cities it is offered in (shown offices only), in admin order. */
  cities: { id: string; name: string }[];
  /** Line icon to draw, when one of the known glyphs applies. */
  icon: ServiceKey | null;
};

/** Known icon names, so a free-text column cannot smuggle in a missing glyph. */
const iconNames = new Set<string>(
  serviceGroups.flatMap((group) => group.services as readonly string[]),
);

function asIcon(value: string | null): ServiceKey | null {
  return value && iconNames.has(value) ? (value as ServiceKey) : null;
}

/**
 * The published service lines, resolved for one locale.
 *
 * Falls back to the original hardcoded list when the table is empty or the
 * database is unreachable — the services section is most of the home page, and
 * a database blip should not empty it.
 *
 * Copy falls back per field rather than per record: a service translated into
 * English but not yet Kurdish shows its English text to a Kurdish reader,
 * which is far better than showing them a blank card.
 */
export async function getPublishedServices(
  locale: string,
): Promise<ResolvedService[]> {
  try {
    const rows = await prisma.service.findMany({
      where: { published: true },
      orderBy: [{ sortOrder: "asc" }, { titleEn: "asc" }],
      select: {
        id: true,
        slug: true,
        group: true,
        icon: true,
        titleEn: true,
        titleAr: true,
        titleKu: true,
        descriptionEn: true,
        descriptionAr: true,
        descriptionKu: true,
        imageData: false,
        imageType: true,
        updatedAt: true,
        comingSoon: true,
        cities: true,
        gallery: {
          select: { id: true },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        },
      },
    });

    if (rows.length === 0) return staticServices(locale);

    // Cities are the offices of admin › Offices, named in this language.
    const offices = visibleOffices(await getSiteContent(), locale as Locale);

    return rows.map((row) => {
      /*
       * `updatedAt` in the query string busts the browser cache the moment an
       * operator replaces a photo. Without it the route's long cache header
       * would keep serving the old image for a year.
       */
      const imageUrl = row.imageType
        ? `/api/services/${row.id}/image?v=${row.updatedAt.getTime()}`
        : `/services/${row.slug}.webp`;
      return {
        id: row.id,
        slug: row.slug,
        group: row.group,
        title:
          (locale === "ar"
            ? row.titleAr
            : locale === "ckb"
              ? row.titleKu
              : null) ?? row.titleEn,
        description:
          (locale === "ar"
            ? row.descriptionAr
            : locale === "ckb"
              ? row.descriptionKu
              : null) ?? row.descriptionEn,
        imageUrl,
        gallery: [
          imageUrl,
          ...row.gallery.map((image) => `/api/services/gallery/${image.id}`),
        ],
        icon: asIcon(row.icon),
        comingSoon: row.comingSoon,
        cities: offices.filter((o) => row.cities.includes(o.id)).map((o) => ({ id: o.id, name: o.name })),
      };
    });
  } catch (error) {
    logReadFallback("static services", error);
    return staticServices(locale);
  }
}

/** The original compiled-in list, read through the message catalogues. */
async function staticServices(locale: string): Promise<ResolvedService[]> {
  const t = await getTranslations({ locale, namespace: "services" });

  return serviceGroups.flatMap((group) =>
    group.services.map((key) => ({
      id: key,
      slug: key,
      group: group.id,
      title: t(`items.${key}.title`),
      description: t(`items.${key}.description`),
      imageUrl: `/services/${key}.webp`,
      gallery: [`/services/${key}.webp`],
      icon: key as ServiceKey,
      comingSoon: comingSoonServices.has(key),
      cities: [],
    })),
  );
}
