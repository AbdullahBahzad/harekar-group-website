import { getRequestConfig } from "next-intl/server";
import { hasLocale } from "next-intl";
import { routing } from "./routing";
import { prisma } from "@/lib/prisma";
import { applyTextOverrides, textOverridesOf } from "@/lib/site-texts";

/** The texts changed or hidden in admin › All texts; none if the database is unreachable. */
async function loadTextOverrides() {
  try {
    const row = await prisma.siteContent.findUnique({ where: { id: "site" }, select: { texts: true } });
    return textOverridesOf(row);
  } catch {
    return {};
  }
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  const messages = (await import(`../messages/${locale}.json`)).default;
  return {
    locale,
    messages: applyTextOverrides(messages, await loadTextOverrides(), locale),
  };
});
