"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { sendMail } from "@/lib/mail";
import { blankSiteContent } from "@/lib/site-content";
import { EMAIL_PATTERN, mailConfigured, notifyRecipients, type NotifyKind } from "@/lib/mail/recipients";

async function assertAdmin() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { isAdmin: true } });
  if (!user?.isAdmin) throw new Error("Not authorised");
}

const COLUMN = { contact: "notifyContact", careers: "notifyCareers" } as const;
const kindOf = (value: FormDataEntryValue | null): NotifyKind => (value === "careers" ? "careers" : "contact");

/** A key under `admin.notify`, plus what the console shows beside it. */
export type NotifyState = { messageKey: string | null; error: boolean; detail?: string };

/** Saves who is emailed for one form (one address per line, or commas). */
export async function saveNotifyEmails(_prev: NotifyState, formData: FormData): Promise<NotifyState> {
  await assertAdmin();
  const kind = kindOf(formData.get("kind"));
  const parts = String(formData.get("emails") ?? "")
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const bad = parts.filter((e) => !EMAIL_PATTERN.test(e));
  if (bad.length) return { messageKey: "invalid", error: true, detail: bad.join(", ") };
  const emails = [...new Set(parts)].slice(0, 20);

  const data = { [COLUMN[kind]]: emails };
  await prisma.siteContent.upsert({
    where: { id: "site" },
    create: { id: "site", ...blankSiteContent(), ...data } as never,
    update: data as never,
  });
  revalidatePath(kind === "careers" ? "/[locale]/admin/applications" : "/[locale]/admin/messages", "page");
  return { messageKey: "saved", error: false };
}

/** Sends a test email to this form's recipients, saying plainly what is missing if it cannot. */
export async function sendNotifyTest(_prev: NotifyState, formData: FormData): Promise<NotifyState> {
  await assertAdmin();
  const kind = kindOf(formData.get("kind"));
  const to = await notifyRecipients(kind);
  if (!to) return { messageKey: "noRecipients", error: true };
  const setup = mailConfigured();
  if (!setup.ok) return { messageKey: "notConfigured", error: true, detail: setup.missing.join(", ") };

  const ok = await sendMail({
    to,
    subject: `Test — Harekar Group website ${kind === "careers" ? "job application" : "contact message"} alerts`,
    text: [
      "This is a test from the Harekar Group website admin.",
      "",
      `New ${kind === "careers" ? "job applications" : "contact messages and service requests"} will be emailed to: ${to}`,
    ].join("\n"),
  });
  return ok ? { messageKey: "testSent", error: false, detail: to } : { messageKey: "testFailed", error: true };
}
