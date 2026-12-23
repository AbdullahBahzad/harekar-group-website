import { prisma } from "@/lib/prisma";
import { applyRuleWords } from "@/lib/rule-words-store";
import { autoFile } from "@/lib/auto-file";
import { normalise } from "@/lib/keyword-match";
import { setLearned, significantWords, type LearnedTerm } from "@/lib/learned";
import { findPlaces } from "@/lib/places";
import { placesOf } from "@/lib/report-geo";
import type { ReportNewsItem } from "@/lib/report-shape";

/**
 * Server side of `learned.ts`: loading what was learned, and learning from a
 * saved report's hand corrections.
 */

export async function loadLearnedTerms(): Promise<LearnedTerm[]> {
  const rows = await prisma.learnedTerm.findMany({ orderBy: { hits: "desc" } }).catch(() => []);
  return rows.map((row) => ({
    kind: row.kind === "place" ? "place" : "type",
    phrase: row.phrase,
    value: row.value,
    hits: row.hits,
    governorate: row.governorate,
    latitude: row.latitude,
    longitude: row.longitude,
  }));
}

/** Loads the learned list and hands it to the rules, before filing on the server. */
export async function applyLearned(): Promise<void> {
  // The admin's word-rule changes go with what was learned: both feed the rules.
  const [terms] = await Promise.all([loadLearnedTerms(), applyRuleWords()]);
  setLearned(terms);
}

/**
 * Learns from the stories of a report just saved:
 *
 * - an event type set by hand that the rules would not have chosen counts
 *   for each meaningful headline word (once the rules choose it themselves,
 *   saving again teaches nothing more);
 * - a place pinned by hand whose name the place list does not know is kept,
 *   with its pin, to be found next time.
 */
export async function learnFromItems(items: ReportNewsItem[]): Promise<void> {
  await applyLearned();
  for (const item of items) {
    const manual = new Set(item.manual ?? []);

    if (manual.has("classification") && item.classification && item.classification !== "GENERAL") {
      const suggested = autoFile(item.title, item.body).classification;
      if (suggested !== item.classification) {
        // Place names say where, not what: "Daquq" — or a village the analyst
        // just pinned — must not become an event-type word.
        const ownPlaces = new Set(placesOf(item).flatMap((p) => (p.area ? significantWords(p.area) : [])));
        const words = significantWords(item.title).filter((w) => !ownPlaces.has(w) && findPlaces(w).length === 0);
        for (const word of words) {
          await prisma.learnedTerm.upsert({
            where: { kind_phrase_value: { kind: "type", phrase: word, value: item.classification } },
            create: { kind: "type", phrase: word, value: item.classification },
            update: { hits: { increment: 1 } },
          });
        }
      }
    }

    const placeByHand = ["governorate", "area", "latitude", "longitude"].some((f) => manual.has(f as never));
    if (placeByHand) {
      for (const place of placesOf(item)) {
        const name = place.area?.trim();
        if (!name || !place.governorate || place.latitude == null || place.longitude == null) continue;
        if (name.length < 3 || name.length > 60) continue;
        // Already a known place: nothing to learn.
        if (findPlaces(name).some((hit) => hit.area && normalise(hit.area) === normalise(name))) continue;
        await prisma.learnedTerm.upsert({
          where: { kind_phrase_value: { kind: "place", phrase: normalise(name), value: name } },
          create: {
            kind: "place",
            phrase: normalise(name),
            value: name,
            governorate: place.governorate,
            latitude: place.latitude,
            longitude: place.longitude,
          },
          update: { hits: { increment: 1 }, governorate: place.governorate, latitude: place.latitude, longitude: place.longitude },
        });
      }
    }
  }
}
