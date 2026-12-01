/**
 * Killed and injured counts read from a story's own words — "three soldiers
 * were killed", "killing 2 and injuring 5", "مقتل 4", "٣ جرحى", "٢ کەس
 * کوژران" — for severity and the casualty figures of the weekly and longer
 * reports. Free rules, no AI; the largest figure found for each counts, so a
 * story that repeats "two killed" is not counted twice.
 *
 * Client-safe: plain functions.
 */

export type Casualties = { killed: number; injured: number };

const WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, dozens: 24, dozen: 12, several: 3,
  واحد: 1, اثنين: 2, اثنان: 2, ثلاثة: 3, أربعة: 4, خمسة: 5, ستة: 6, سبعة: 7, ثمانية: 8, تسعة: 9, عشرة: 10,
  یەک: 1, دوو: 2, سێ: 3, چوار: 4, پێنج: 5, شەش: 6, حەوت: 7, هەشت: 8, نۆ: 9, دە: 10,
};

/** Arabic-Indic (٠-٩) and Persian/Kurdish (۰-۹) digits as 0-9. */
function westernDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

const NUM = String.raw`(\d{1,4}|${Object.keys(WORDS).sort((a, b) => b.length - a.length).join("|")})`;
// "people", "soldiers", "members of the security forces" …: up to five words between the number and the verb.
// A word between may not be "and" or another casualty verb, so "killed six and injured four" keeps them apart.
const GAP = String.raw`(?:\s+(?!and\b|or\b|killed\b|injured\b|wounded\b|dead\b|died\b)[\p{L}\-']+){0,5}?\s+(?:were\s+|have\s+been\s+|was\s+|are\s+)?`;

const KILLED: RegExp[] = [
  new RegExp(String.raw`\b${NUM}${GAP}(?:killed|dead|died|slain|martyred|lost their lives)\b`, "giu"),
  new RegExp(String.raw`\b(?:killing|killed|kills|kill)\s+(?:at least\s+|about\s+)?${NUM}\b`, "giu"),
  new RegExp(String.raw`\bdeath toll\s+(?:rose\s+to|of|reached|climbed\s+to|stands\s+at)\s+${NUM}\b`, "giu"),
  new RegExp(String.raw`(?:مقتل|استشهاد|وفاة)\s+${NUM}`, "gu"),
  new RegExp(String.raw`${NUM}\s+(?:قتلى|قتيلا|قتيل|شهداء|شهيد|ضحايا)`, "gu"),
  new RegExp(String.raw`${NUM}\s+(?:کەس\s+)?(?:کوژران|کوژرا|گیانیان لەدەستدا|شەهید بوون)`, "gu"),
];
const INJURED: RegExp[] = [
  new RegExp(String.raw`\b${NUM}${GAP}(?:injured|wounded|hurt)\b`, "giu"),
  new RegExp(String.raw`\b(?:injuring|wounding|injured|wounded)\s+(?:at least\s+|about\s+)?${NUM}\b`, "giu"),
  new RegExp(String.raw`(?:إصابة|اصابة|جرح)\s+${NUM}`, "gu"),
  new RegExp(String.raw`${NUM}\s+(?:جرحى|مصابين|مصابا|جريح)`, "gu"),
  new RegExp(String.raw`${NUM}\s+(?:کەس\s+)?(?:بریندار|برینداربوون)`, "gu"),
];

function value(token: string): number {
  const n = Number(token);
  if (Number.isFinite(n)) return n;
  return WORDS[token.toLowerCase()] ?? 0;
}

function largest(text: string, patterns: RegExp[]): number {
  let best = 0;
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const n = value(match[1]);
      // Years and IDs are not casualty counts.
      if (n > 0 && n < 1000) best = Math.max(best, n);
    }
  }
  return best;
}

export function extractCasualties(title: string, body = ""): Casualties {
  const text = westernDigits(`${title}. ${body}`);
  return { killed: largest(text, KILLED), injured: largest(text, INJURED) };
}

/** Sum over stories. */
export function totalCasualties(stories: { title: string; body: string }[]): Casualties {
  return stories.reduce(
    (sum, s) => {
      const c = extractCasualties(s.title, s.body);
      return { killed: sum.killed + c.killed, injured: sum.injured + c.injured };
    },
    { killed: 0, injured: 0 },
  );
}
