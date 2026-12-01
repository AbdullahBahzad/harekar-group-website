import { normalise } from "@/lib/keyword-match";

/**
 * The same event reported by several outlets — Rudaw, Kurdistan24 and
 * Shafaq often carry one story under slightly different headlines — found
 * from the headlines' shared words, so the fetch list shows it once with
 * "also reported by". Free word comparison, no AI: two headlines are the
 * same story when most of the meaningful words of the shorter one appear in
 * the other. Different languages are not matched.
 *
 * Client-safe.
 */

const STOP = new Set(
  `a an the of in on at to for from by with and or as is are was were be been has have had its it this that these those
  after before over under into amid near says said say new over more than about up out off his her their our your
  will would can could may might also who what when where which while during against between ahead`
    .split(/\s+/)
    .filter(Boolean),
);

function keyWords(title: string): Set<string> {
  return new Set(
    normalise(title)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3 && !STOP.has(w))
      // Plural and possessive endings: "families" / "family", "iraq's" / "iraq".
      .map((w) => w.replace(/(ies)$/, "y").replace(/(es|s)$/, "")),
  );
}

const NUMBER_WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
  eleven: "11", twelve: "12", twenty: "20", thirty: "30", fifty: "50", hundred: "100",
};

/** The numbers a headline gives, digits or words: "seven more", "10 French", "386 families". */
function numbersOf(title: string): Set<string> {
  const text = normalise(title).replace(/,(?=\d{3})/g, "");
  const found = new Set<string>(text.match(/\d+/g) ?? []);
  for (const word of text.split(/[^\p{L}]+/u)) if (NUMBER_WORDS[word]) found.add(NUMBER_WORDS[word]);
  return found;
}

export type StoryLink = { source: string; url: string; title: string };

/**
 * For each headline URL, the other outlets' versions of the same story.
 * The first one met in `items` leads; the others have `duplicateOf` set to
 * its URL.
 */
export function groupSameStories<T extends StoryLink>(
  items: T[],
): Map<string, { duplicateOf: string | null; others: StoryLink[] }> {
  const words = items.map((item) => keyWords(item.title));
  const numbers = items.map((item) => numbersOf(item.title));
  const result = new Map<string, { duplicateOf: string | null; others: StoryLink[] }>();
  for (const item of items) result.set(item.url, { duplicateOf: null, others: [] });

  for (let i = 0; i < items.length; i++) {
    if (result.get(items[i].url)!.duplicateOf) continue;
    for (let j = i + 1; j < items.length; j++) {
      if (items[j].source === items[i].source || result.get(items[j].url)!.duplicateOf) continue;
      const a = words[i];
      const b = words[j];
      const smaller = a.size <= b.size ? a : b;
      const larger = smaller === a ? b : a;
      if (smaller.size < 3) continue;
      // Both give numbers and none match: two different events ("10 sentenced" / "seven sentenced").
      if (numbers[i].size > 0 && numbers[j].size > 0 && ![...numbers[i]].some((n) => numbers[j].has(n))) continue;
      let shared = 0;
      for (const w of smaller) if (larger.has(w)) shared += 1;
      if (shared / smaller.size >= 0.6) {
        result.get(items[j].url)!.duplicateOf = items[i].url;
        result.get(items[i].url)!.others.push({ source: items[j].source, url: items[j].url, title: items[j].title });
      }
    }
  }
  return result;
}
