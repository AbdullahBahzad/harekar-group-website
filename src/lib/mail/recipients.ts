import { prisma } from "@/lib/prisma";

export type NotifyKind = "contact" | "careers";

const COLUMN = { contact: "notifyContact", careers: "notifyCareers" } as const;

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The addresses saved in admin for one form, if any. */
export async function savedRecipients(kind: NotifyKind): Promise<string[]> {
  try {
    const row = await prisma.siteContent.findUnique({ where: { id: "site" }, select: { [COLUMN[kind]]: true } });
    const list = (row as Record<string, unknown> | null)?.[COLUMN[kind]];
    return Array.isArray(list) ? list.filter((e): e is string => typeof e === "string" && EMAIL_PATTERN.test(e)) : [];
  } catch {
    return [];
  }
}

/** The server's MAIL_TO, which may itself list several addresses. */
export function defaultRecipients(): string[] {
  return (process.env.MAIL_TO ?? "").split(/[,;\s]+/).filter((e) => EMAIL_PATTERN.test(e));
}

/**
 * Who is emailed when the contact form or the job form is sent: the addresses
 * set in admin (Messages, Applications), otherwise MAIL_TO. Comma-joined for
 * the transport; null when there is no one to tell.
 */
export async function notifyRecipients(kind: NotifyKind): Promise<string | null> {
  const saved = await savedRecipients(kind);
  const list = saved.length ? saved : defaultRecipients();
  return list.length ? list.join(", ") : null;
}

/** Whether mail can actually leave the server (not only be written to the log). */
export function mailConfigured(): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  if (process.env.MAIL_TRANSPORT !== "smtp") missing.push("MAIL_TRANSPORT=smtp");
  for (const name of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "MAIL_FROM"]) if (!process.env[name]?.trim()) missing.push(name);
  return { ok: missing.length === 0, missing };
}
