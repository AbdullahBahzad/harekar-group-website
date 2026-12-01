import { normalise } from "@/lib/keyword-match";
import type { EventClassification, GovernorateKey } from "@/lib/report-shape";

/**
 * What the auto-filing has learned from Harekar's own corrections (see
 * `learn.ts`, which records them when a report is saved):
 *
 * - **Event-type words.** When an analyst changes a story's event type by
 *   hand, the headline's meaningful words are counted against the type
 *   chosen. A word counts once it has pointed the same way at least twice
 *   and in at least 3 of every 4 corrections.
 * - **Places.** A town, village, field or checkpoint an analyst pinned by
 *   hand is pinned automatically the next time a story names it.
 *
 * The list is loaded from the database and handed to the rules with
 * `setLearned` — on the server before filing, and in the browser by the
 * console — so `autoFile` stays a plain, synchronous function. Client-safe.
 */

export type LearnedTerm = {
  kind: "type" | "place";
  phrase: string;
  value: string;
  hits: number;
  governorate: string | null;
  latitude: number | null;
  longitude: number | null;
};

export type LearnedPlace = { name: string; governorate: GovernorateKey; lat: number; lng: number };

const MIN_HITS = 2;
const MIN_SHARE = 0.75;

let typeWords = new Map<string, EventClassification>();
let places: LearnedPlace[] = [];
let loadedFrom: LearnedTerm[] | null = null;

/** Hands the learned list to the rules. Cheap to call again with the same list. */
export function setLearned(terms: LearnedTerm[]): void {
  if (terms === loadedFrom) return;
  loadedFrom = terms;

  const byPhrase = new Map<string, { value: string; hits: number }[]>();
  for (const term of terms) {
    if (term.kind !== "type") continue;
    const list = byPhrase.get(term.phrase) ?? [];
    list.push({ value: term.value, hits: term.hits });
    byPhrase.set(term.phrase, list);
  }
  const words = new Map<string, EventClassification>();
  for (const [phrase, list] of byPhrase) {
    const total = list.reduce((n, t) => n + t.hits, 0);
    const best = list.reduce((a, b) => (b.hits > a.hits ? b : a));
    if (best.hits >= MIN_HITS && best.hits / total >= MIN_SHARE) words.set(phrase, best.value as EventClassification);
  }
  typeWords = words;

  places = terms
    .filter((t) => t.kind === "place" && t.governorate && t.latitude != null && t.longitude != null)
    .map((t) => ({ name: t.value, governorate: t.governorate as GovernorateKey, lat: t.latitude!, lng: t.longitude! }));
}

export const learnedTypeWords = () => typeWords;
export const learnedPlaces = () => places;

const STOP = new Set(
  `the and for from with into over under after before amid near says said say new more than about out off his her their our
  will would can could may might also who what when where which while during against between ahead this that these those
  has have had its are was were been being iraq iraqi kurdistan region kri krg government official officials people`
    .split(/\s+/)
    .filter(Boolean),
);

/** A headline's meaningful words: lower-case, no small or common words, plural "s" dropped. */
export function significantWords(title: string): string[] {
  return [
    ...new Set(
      normalise(title)
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w))
        .map((w) => w.replace(/(ies)$/, "y").replace(/(?<!s)s$/, "")),
    ),
  ];
}
