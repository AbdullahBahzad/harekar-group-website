import { normalise } from "@/lib/keyword-match";

/**
 * Admin changes to the built-in word rules (Sources → Word rules): words
 * added to a list and built-in words taken out of it, per list. The rules in
 * `auto-file.ts` (event type, category, severity) and `headline-relevance.ts`
 * (the security-news filter) read their lists through `editedWords`, so a
 * change applies everywhere the rules run, server and browser alike — the
 * same hand-over pattern as `learned.ts`. Client-safe.
 *
 * List keys: `type:<EventClassification>`, `category:<ReportCategory>`,
 * `severity:HIGH` / `severity:MEDIUM`, `news:security`, `news:offTopic`.
 */

export type RuleWordEdit = { add: string[]; remove: string[] };
export type RuleWordEdits = Record<string, RuleWordEdit>;

let edits: RuleWordEdits = {};
let version = 0;
let loadedFrom: RuleWordEdits | null = null;

/** Hands the saved changes to the rules. Cheap to call again with the same object. */
export function setRuleWordEdits(next: RuleWordEdits | null | undefined): void {
  const value = next ?? {};
  if (value === loadedFrom) return;
  loadedFrom = value;
  edits = value;
  version += 1;
}

/** Changes the rules are using now (for the admin panel's tester). */
export function currentRuleWordEdits(): RuleWordEdits {
  return edits;
}

/** Bumped on every change, so callers can cache edited lists. */
export function ruleWordsVersion(): number {
  return version;
}

const key = (word: string) => normalise(word.replace(/\$$/, ""));

/** A built-in list with the admin's changes applied. */
export function editedWords(list: string, builtIn: readonly string[]): string[] {
  const edit = edits[list];
  if (!edit || (edit.add.length === 0 && edit.remove.length === 0)) return [...builtIn];
  const removed = new Set(edit.remove.map(key));
  const kept = builtIn.filter((word) => !removed.has(key(word)));
  const have = new Set(kept.map(key));
  for (const word of edit.add) {
    const k = key(word);
    if (k && !have.has(k)) {
      have.add(k);
      kept.push(word);
    }
  }
  return kept;
}

/** Cleans changes as sent from the panel: trimmed, de-duplicated, bounded. */
export function cleanRuleWordEdits(raw: unknown, knownLists: ReadonlySet<string>): RuleWordEdits {
  const out: RuleWordEdits = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [list, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!knownLists.has(list) || !value || typeof value !== "object") continue;
    const clean = (words: unknown) => {
      const seen = new Set<string>();
      const result: string[] = [];
      for (const word of Array.isArray(words) ? words : []) {
        const text = String(word).trim().replace(/\s+/g, " ").slice(0, 60);
        const k = key(text);
        if (!k || seen.has(k)) continue;
        seen.add(k);
        result.push(text);
      }
      return result.slice(0, 300);
    };
    const edit = { add: clean((value as RuleWordEdit).add), remove: clean((value as RuleWordEdit).remove) };
    if (edit.add.length || edit.remove.length) out[list] = edit;
  }
  return out;
}
