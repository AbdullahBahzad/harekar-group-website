import { prisma } from "@/lib/prisma";
import { builtInRuleLists } from "@/lib/auto-file";
import { builtInFilterLists } from "@/lib/headline-relevance";
import { cleanRuleWordEdits, setRuleWordEdits, type RuleWordEdits } from "@/lib/rule-words";

/** Server side of `rule-words.ts`: the saved changes, and the list keys they may name. */

export function allRuleLists() {
  return [...builtInRuleLists(), ...builtInFilterLists()];
}

export function ruleListKeys(): Set<string> {
  return new Set(allRuleLists().map((list) => list.key));
}

/** The saved changes; none (or no table yet, before the migration) reads as none. */
export async function loadRuleWordEdits(): Promise<RuleWordEdits> {
  try {
    const row = await prisma.ruleWords.findUnique({ where: { id: "default" } });
    return cleanRuleWordEdits(row?.data, ruleListKeys());
  } catch (error) {
    console.error("Could not load the word rules", error);
    return {};
  }
}

/** Hands the saved changes to the rules, before filing or fetching on the server. */
export async function applyRuleWords(): Promise<RuleWordEdits> {
  const edits = await loadRuleWordEdits();
  setRuleWordEdits(edits);
  return edits;
}

/** Headlines marked "Not useful" lately (URLs): a homepage keeps a story only a few days. */
export async function listRecentNotUseful(days = 30): Promise<string[]> {
  try {
    const rows = await prisma.newsFeedback.findMany({
      where: { createdAt: { gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) } },
      select: { url: true },
      orderBy: { createdAt: "desc" },
      take: 3000,
    });
    return rows.map((row) => row.url);
  } catch {
    return [];
  }
}

/** How many headlines were ever marked "Not useful"; no table yet reads as none. */
export async function countNotUseful(): Promise<number> {
  try {
    return await prisma.newsFeedback.count();
  } catch {
    return 0;
  }
}
