import { autoFile, firstSentences } from "@/lib/auto-file";
import { isBoilerplate } from "@/lib/article-extract";
import { stripTimestamp } from "@/lib/headlines";

/**
 * Cleans stories saved before the Dec 2026 fetching fixes: a news site's
 * headline ticker copied into the text, site furniture ("Copy link",
 * "Read more: …"), time stamps in titles, and the places and tags those
 * caused (a Strait of Hormuz story pinned at Kirkuk because the ticker said
 * "Kirkuk"; "a drone hit a boat" pinned at the town of Hit).
 *
 * Nothing is fetched again and nothing typed by hand is lost: only lines that
 * repeat across several stories (a ticker, never reporting) and boilerplate
 * lines are removed, and tags marked as entered by hand are kept.
 */

export type SavedEvent = {
  id: string;
  title: string;
  body: string;
  shortSummary: string | null;
  manualFields: string[];
};

/** A line seen in this many different stories is a ticker, not reporting. */
const REPEATED_IN = 3;

const lineKey = (line: string) => line.toLowerCase().replace(/\s+/g, " ").trim();

export function repeatedLines(events: SavedEvent[]): Set<string> {
  const count = new Map<string, number>();
  for (const event of events) {
    const lines = new Set(event.body.split(/\n+/).map(lineKey).filter(Boolean));
    for (const line of lines) count.set(line, (count.get(line) ?? 0) + 1);
  }
  return new Set([...count].filter(([, n]) => n >= REPEATED_IN).map(([line]) => line));
}

/** The cleaned fields of one story (the caller saves only those that changed). */
export function cleanEvent(event: SavedEvent, repeated: Set<string>) {
  const title = stripTimestamp(event.title) || event.title;
  const kept = event.body
    .split(/\n/)
    // Page furniture run into the end of a paragraph: "… Subscribe to our
    // Telegram channel … Copy link Copy link Top news … Loading……".
    .map((line) => line.replace(/\s*(subscribe to our\b|copy link\b|top news\b|loading\.{2,}).*$/i, "").trimEnd())
    .filter((line) => !line.trim() || (!repeated.has(lineKey(line)) && !isBoilerplate(line.trim())));
  const body = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim() || event.body;
  const textChanged = title !== event.title || body !== event.body;

  // Tags and places read again from the cleaned words; hand-entered ones stay.
  const filing = autoFile(title, body);
  const manual = new Set(event.manualFields);
  const placeByHand = ["governorate", "area", "latitude", "longitude"].some((f) => manual.has(f));
  const shortSummary =
    textChanged && (!event.shortSummary || event.shortSummary === firstSentences(event.body))
      ? firstSentences(body) || null
      : event.shortSummary;

  return {
    title,
    body,
    shortSummary,
    ...(manual.has("classification") ? {} : { classification: filing.classification }),
    ...(manual.has("category") ? {} : { category: filing.category }),
    ...(manual.has("severity") ? {} : { severity: filing.severity }),
    ...(manual.has("region") || !filing.region ? {} : { region: filing.region }),
    ...(placeByHand
      ? {}
      : {
          governorate: filing.governorate ?? null,
          area: filing.area ?? null,
          latitude: filing.latitude ?? null,
          longitude: filing.longitude ?? null,
          places: filing.places ?? [],
        }),
  };
}
