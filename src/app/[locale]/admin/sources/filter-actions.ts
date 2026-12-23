"use server";

import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { cleanRuleWordEdits, setRuleWordEdits, type RuleWordEdits } from "@/lib/rule-words";
import { ruleListKeys } from "@/lib/rule-words-store";

async function operator(): Promise<{ id: string; isAdmin: boolean }> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, isAdmin: true, canManageReports: true },
  });
  if (!user?.isAdmin && !user?.canManageReports) throw new Error("Not authorised");
  return { id: user.id, isAdmin: user.isAdmin };
}

/* ---- "Not useful" on a fetched headline -------------------------------------- */

/** Marks a fetched headline "Not useful": hidden from later fetches, and an example for the model. */
export async function markNotUseful(input: { title: string; url: string }): Promise<void> {
  const { id } = await operator();
  const title = String(input.title ?? "").trim().slice(0, 300);
  const url = String(input.url ?? "").trim().slice(0, 1000);
  if (!title || !/^https?:\/\//.test(url)) return;
  await prisma.newsFeedback.upsert({
    where: { url },
    create: { url, title, createdById: id },
    update: { title, verdict: "notUseful", createdById: id },
  });
}

/** "Useful after all": takes the mark back. */
export async function unmarkNotUseful(url: string): Promise<void> {
  await operator();
  await prisma.newsFeedback.deleteMany({ where: { url: String(url) } });
}

/* ---- Word rules ----------------------------------------------------------------- */

/** Saves the admin's changes to the built-in word lists (full admins only). */
export async function saveRuleWords(raw: unknown): Promise<RuleWordEdits> {
  const user = await operator();
  if (!user.isAdmin) throw new Error("Only full admins can change the word rules");
  const edits = cleanRuleWordEdits(raw, ruleListKeys());
  await prisma.ruleWords.upsert({
    where: { id: "default" },
    create: { id: "default", data: edits as Prisma.InputJsonValue, updatedById: user.id },
    update: { data: edits as Prisma.InputJsonValue, updatedById: user.id },
  });
  setRuleWordEdits(edits);
  revalidatePath("/[locale]/admin/sources", "page");
  return edits;
}
