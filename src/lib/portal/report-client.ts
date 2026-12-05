import { prisma } from "@/lib/prisma";

/**
 * The report client a portal account belongs to — the client whose
 * "Portal accounts" list names its email — so its own exports carry that
 * client's logo, area and emergency numbers. Null when none does.
 */
export async function portalReportClientId(email: string | null | undefined): Promise<string | null> {
  const address = email?.trim().toLowerCase();
  if (!address) return null;
  const client = await prisma.reportClient
    .findFirst({ where: { portalEmails: { has: address } }, select: { id: true } })
    .catch(() => null);
  return client?.id ?? null;
}
