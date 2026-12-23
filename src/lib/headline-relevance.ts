import type { Headline } from "@/lib/headlines";
import { THREAT_LEVELS, type ThreatLevel } from "@/lib/report-shape";
import { hits, normalise } from "@/lib/keyword-match";
import { editedWords, ruleWordsVersion } from "@/lib/rule-words";
import { predictField, type FieldModel } from "@/lib/story-model";

/**
 * Orders a source's headlines so the ones a security bulletin cares about
 * lead the list, and festival/sport/culture pieces sink toward the bottom.
 *
 * This sorts; it does not hide anything. The eleven sources are a mixed
 * feed by nature — a festival story sits next to a security incident on the
 * same homepage — and which of those belongs in the report is still the
 * analyst's call (see `reports.ts`). Burying the signal under sports scores
 * every day made that call tedious rather than easier, so this only changes
 * the order the analyst has to scan, never which stories they can pick from.
 *
 * Keyword matching, not a model: cheap, instant, needs no API key, and good
 * enough for a sort where being roughly right beats being exactly right —
 * a borderline story that scores 0 just lands in the middle, not lost.
 */

const HIGH_PRIORITY_EN = [
  // violence / security incidents
  "attack",
  "explosion",
  "explosive",
  " ied",
  "bomb",
  "blast",
  "shooting",
  "shot dead",
  "gunfire",
  "clash",
  "killed",
  "kills",
  "death toll",
  "wounded",
  "injured",
  "kidnap",
  "hostage",
  "terroris",
  "isis",
  "islamic state",
  "pkk",
  "militia",
  "militant",
  "insurgent",
  "assassinat",
  "raid",
  "arrest",
  "detain",
  "smuggl",
  "drone",
  "missile",
  "rocket",
  "airstrike",
  "strike on",
  // military / security forces
  "military",
  "army",
  "troops",
  "armed forces",
  "security forces",
  "asayish",
  "peshmerga",
  "police",
  "checkpoint",
  "border crossing",
  // unrest / disorder
  "protest",
  "riot",
  "unrest",
  "curfew",
  "clash with",
  // corruption / legal
  "corruption",
  "embezzle",
  "fraud",
  "sentenc",
  "convict",
  // political
  "government",
  "parliament",
  "cabinet",
  "minister",
  "election",
  "coalition",
  "kdp",
  "puk",
  "president",
  "prime minister",
  "dispute",
  "crisis",
  "tension",
  "sanction",
  "sovereignty",
  // economic / infrastructure disruption
  "currency",
  "dinar",
  "exchange rate",
  "fuel shortage",
  "gasoline",
  "shortage",
  "shutdown",
  "closure",
  "blockade",
  "flood",
  "earthquake",
  " fire ",
  "evacuat",
  "displace",
  "idp camp",
  "refugee",
  "outbreak",
  "epidemic",
];

const LOW_PRIORITY_EN = [
  "festival",
  "concert",
  "cinema",
  "exhibition",
  "art show",
  "tourism",
  "tourist",
  "championship",
  "football",
  "soccer",
  " match",
  "wins gold",
  "wins silver",
  "medal",
  "celebrat",
  "carnival",
  "music",
  "singer",
  "actor",
  "actress",
  "fashion",
  "recipe",
  "wedding",
  "birthday",
];

/** A smaller supplementary list for the Arabic (964 Media) and Kurdish (Kurdiu) sources. */
const HIGH_PRIORITY_OTHER = [
  "هجوم",
  "انفجار",
  "اعتقال",
  "تفجير",
  "مسلح",
  "احتجاج",
  "اشتباك",
  "پەلامار",
  "تەقینەوە",
  "دەستگیرکردن",
  "ناڕەزایی",
  "پارتیزان",
];

const LOW_PRIORITY_OTHER = [
  "مهرجان",
  "فستيفال",
  "سياحة",
  "فیستیڤاڵ",
  "گەشتیاری",
  "هونەر",
];

export function relevanceScore(title: string): number {
  const lower = title.toLowerCase();
  let score = 0;
  for (const kw of HIGH_PRIORITY_EN) if (lower.includes(kw)) score += 1;
  for (const kw of LOW_PRIORITY_EN) if (lower.includes(kw)) score -= 1;
  for (const kw of HIGH_PRIORITY_OTHER) if (title.includes(kw)) score += 1;
  for (const kw of LOW_PRIORITY_OTHER) if (title.includes(kw)) score -= 1;
  return score;
}

/** The sort's score, with off-topic subjects (markets, gadgets, sport) sinking further. */
function sortScore(title: string): number {
  return relevanceScore(title) - 2 * countWords(normalise(title), filterLists().offTopic);
}

/** Highest-scoring first; ties keep their original (homepage) order. */
export function sortByRelevance(headlines: Headline[]): Headline[] {
  return headlines
    .map((headline, index) => ({ headline, index, score: sortScore(headline.title) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.headline);
}

/**
 * A rough severity guess for the "minimum severity" filter in the console —
 * reuses the same keyword score as the sort above rather than a second,
 * separately-tuned scale, since both are answering the same underlying
 * question ("how much does this keyword match look like a security
 * story") at different thresholds.
 *
 * This is a keyword count, not a judgement of actual severity — a story
 * mentioning three unrelated security terms in passing scores the same as
 * one describing an actual attack. Good enough to hide festival coverage
 * behind "Moderate and up"; not a replacement for the analyst reading the
 * headline.
 */
export function classifySeverity(title: string): ThreatLevel {
  const score = relevanceScore(title);
  if (score >= 3) return "CRITICAL";
  if (score === 2) return "HIGH";
  if (score === 1) return "MODERATE";
  return "LOW";
}

/** Ordinal index into `THREAT_LEVELS`, for a "at least this severity" comparison. */
export function meetsMinimumSeverity(
  title: string,
  minimum: ThreatLevel,
): boolean {
  return THREAT_LEVELS.indexOf(classifySeverity(title)) >= THREAT_LEVELS.indexOf(minimum);
}

/* ---- security-news filter ------------------------------------------------- */

/*
 * The fetch list hides stories that are not security news for Iraq and the
 * Kurdistan Region (shares, phones, football, films…). Still keyword rules,
 * free and instant, but as a filter rather than a sort: what it hides stays
 * one click away ("Show hidden"), so a misjudged story is never lost.
 *
 * Latin words match from the start of a word ("strike" finds "strikes",
 * not "airstrikes" — that one is listed itself); Arabic and Kurdish ones
 * anywhere in a word, since prefixes attach to it (see `keyword-match.ts`).
 */

/** Words of a security, political or humanitarian story. */
const SECURITY_WORDS = [
  // violence and incidents
  "attack", "explosion", "explosive", "ied", "bomb", "blast", "shooting", "shot", "gunfire", "gunmen", "gunman", "clash",
  "kill", "dead", "death", "died", "wounded", "injur", "casualt", "victim", "kidnap", "abduct", "hostage", "terror",
  "isis", "daesh", "islamic state", "pkk", "pjak", "ypg", "sdf", "militia", "militant", "insurgen", "assassin", "raid",
  "arrest", "detain", "captur", "smuggl", "traffick", "drug", "narcotic", "drone", "uav", "missile", "rocket", "mortar",
  "airstrike", "air strike", "strike", "shell", "bombard", "artillery", "sniper", "landmine", "mine", "ambush", "murder",
  "crime", "criminal", "suicide", "fire", "blaze", "accident", "collapse", "crash",
  // forces and conflict
  "military", "army", "troops", "soldier", "armed", "security", "forces", "asayish", "peshmerga", "police", "checkpoint",
  "border", "war", "conflict", "ceasefire", "truce", "offensive", "operation", "coalition", "nato", "weapon",
  "threat", "warn", "alert", "escalat", "retaliat", "invasion", "occupation", "hezbollah", "houthi", "irgc", "quds force",
  "kataib", "hashd", "pmf", "popular mobilization",
  // unrest and justice
  "protest", "demonstrat", "riot", "unrest", "curfew", "strike action", "sit-in", "corruption", "embezzl", "fraud",
  "brib", "sentenc", "convict", "court", "trial", "execution", "prison", "jail", "investigat",
  // politics
  "government", "parliament", "cabinet", "minister", "election", "vote", "kdp", "puk", "president", "prime minister",
  "governor", "dispute", "crisis", "tension", "sanction", "sovereignty", "diplomat", "embassy", "consulate", "envoy",
  "nuclear", "federal", "budget", "salar", "talks", "agreement", "deal",
  // economy, services, disasters
  "dinar", "exchange rate", "dollar", "fuel", "gasoline", "electricity", "power outage", "blackout", "shortage",
  "shutdown", "closure", "closed", "blockade", "pipeline", "oil", "gas field", "refinery", "flood", "earthquake",
  "storm", "drought", "dust storm", "evacuat", "displace", "idp", "refugee", "migrant", "outbreak", "epidemic",
  "cholera", "airport", "flight", "travel ban", "visa",
  // Arabic
  "هجوم", "انفجار", "تفجير", "عبوه", "ناسفه", "اغتيال", "اعتقال", "القبض", "مسلح", "اشتباك", "قتل", "مقتل", "قتيل", "اصابه",
  "جريح", "ضحايا", "خطف", "اختطاف", "ارهاب", "داعش", "مخدرات", "تهريب", "مسيره", "صاروخ", "قصف", "غاره", "ضربه", "هاون",
  "عسكري", "الجيش", "القوات", "الامن", "امني", "الشرطه", "البيشمركه", "الحشد", "الاسايش", "الحدود", "حدودي", "حرب",
  "عمليه", "تحذير", "تهديد", "احتجاج", "تظاهر", "اعتصام", "فساد", "محكمه", "حكم بالسجن", "اعدام", "الحكومه", "البرلمان",
  "مجلس النواب", "وزير", "انتخابات", "رئيس الوزراء", "محافظ", "ازمه", "توتر", "عقوبات", "السفاره", "الرواتب", "الموازنه",
  "النفط", "الدولار", "الكهرباء", "القضاء", "النزاهه", "يحذر", "حذر", "الكتائب", "المقاومه", "الفصائل", "حريق", "فيضان", "سيول", "زلزال", "نزوح", "النازحين", "حادث", "مطار",
  // Kurdish (Sorani)
  "هێرش", "پەلامار", "تەقینەوە", "تەقاندنەوە", "کوشتن", "کوژرا", "بریندار", "قوربانی", "ڕفاندن", "تیرۆر", "داعش",
  "دەستگیر", "چەکدار", "پێکدادان", "درۆن", "مووشەک", "بۆمباران", "تۆپباران", "سوپا", "هێز", "ئاسایش", "پۆلیس",
  "پێشمەرگە", "حەشد", "سنوور", "شەڕ", "ناڕەزایی", "خۆپیشاندان", "گەندەڵی", "دادگا", "زیندان", "حکومەت", "پەرلەمان",
  "وەزیر", "هەڵبژاردن", "سەرۆک", "پارێزگار", "قەیران", "ئاڵۆزی", "سزا", "مووچە", "بودجە", "نەوت", "دۆلار", "کارەبا",
  "وەزارەت", "فراکسیۆن", "پارتی", "یەکێتی", "بارزانی", "تاڵەبانی", "سووتەمەنی", "غاز", "ئاگر", "لافاو", "بوومەلەرزە", "ئاوارە", "ڕووداو", "فڕۆکەخانە", "بێهۆشبەر",
];

/** Words of a story the bulletin never wants: markets, gadgets, sport, show business. */
const OFF_TOPIC_WORDS = [
  // companies, markets, gadgets
  "nvidia", "apple", "iphone", "ipad", "samsung", "galaxy", "google", "android", "microsoft", "windows", "facebook", "instagram", "whatsapp", "tiktok", "youtube", "netflix", "amazon", "tesla", "elon musk", "openai",
  "chatgpt", "spacex", "huawei", "xiaomi", "smartphone", "laptop", "gadget", "app store", "chip",
  "semiconductor", "startup", "stock", "shares", "nasdaq", "dow jones", "s&p", "wall street", "investor", "earnings",
  "market cap", "valuation", "ipo", "bitcoin", "crypto", "ethereum", "blockchain", "gold price",
  // sport
  "football", "soccer", "match", "league", "champions", "championship", "fifa", "uefa", "olympic", "medal",
  "goal", "coach", "player", "striker", "midfielder", "tournament", "stadium", "basketball", "tennis", "formula 1",
  "boxing", "wrestling", "real madrid", "barcelona", "messi", "ronaldo",
  // culture, show business, lifestyle
  "festival", "concert", "cinema", "film", "movie", "series", "drama", "actor", "actress", "singer", "song", "album",
  "music", "celebrity", "fashion", "beauty", "recipe", "food", "restaurant", "wedding", "birthday", "diet",
  "fitness", "horoscope", "exhibition", "museum", "book fair", "tourism", "tourist", "carnival", "gaming",
  "playstation", "xbox", "oscar", "grammy",
  // Arabic
  "نفيديا", "ابل", "ايفون", "سامسونج", "جوجل", "غوغل", "مايكروسوفت", "تسلا", "ماسك", "الذكاء الاصطناعي", "هاتف",
  "اسهم", "البورصه", "بيتكوين", "العملات المشفره", "كره القدم", "مباراه", "الدوري", "منتخب", "بطوله", "كاس", "ملعب",
  "مدرب", "لاعب", "هدف", "ميداليه", "مهرجان", "فستيفال", "حفل", "فيلم", "مسلسل", "فنان", "فنانه", "مطرب", "اغنيه",
  "موسيقى", "ازياء", "جمال", "وصفه", "مطعم", "سياحه", "معرض", "رياضه",
  // Kurdish (Sorani)
  "ئایفۆن", "سامسۆنگ", "گووگڵ", "تێسلا", "زیرەکی دەستکرد", "مۆبایل", "پشک", "بیتکۆین", "تۆپی پێ", "یاری",
  "یاریزان", "یانە", "خول", "پاڵەوانێتی", "مەشقکەر", "گۆڵ", "مەدالیا", "فیستیڤاڵ", "ئاهەنگ", "فیلم", "زنجیرە",
  "هونەرمەند", "گۆرانی", "مۆسیقا", "مۆدە", "جوانی", "خواردن", "چێشتخانە", "گەشتیاری", "پێشانگا", "وەرزش",
];

const countHits = (text: string, words: string[]) => words.filter((word) => hits(text, word)).length;

/** The two filter lists as the admin edited them (Sources → Word rules). */
let listCache: { version: number; security: string[]; offTopic: string[] } | null = null;
function filterLists() {
  const version = ruleWordsVersion();
  if (!listCache || listCache.version !== version) {
    listCache = {
      version,
      security: editedWords("news:security", SECURITY_WORDS),
      offTopic: editedWords("news:offTopic", OFF_TOPIC_WORDS),
    };
  }
  return listCache;
}

/** The filter's two lists as built in, for the Word rules panel. */
export function builtInFilterLists(): { key: string; group: "news"; value: string; words: string[] }[] {
  return [
    { key: "news:security", group: "news", value: "security", words: SECURITY_WORDS },
    { key: "news:offTopic", group: "news", value: "offTopic", words: OFF_TOPIC_WORDS },
  ];
}

/*
 * Off-topic words in Arabic script must be whole words (with the usual
 * prefixes and endings): short ones like كاس or یانە sit inside many
 * unrelated words, and a wrong hit here hides a story.
 */
const PREFIX = "(?:و|ف|ب|ل|ك)?(?:ال)?";
const SUFFIX = "(?:ه|ها|هم|ات|ين|ون|ي|يه|يك|ان|اني|هكه|هكان|هكاني|يكي)?";
const wordPatterns = new Map<string, RegExp>();
function hitsWord(text: string, word: string): boolean {
  const key = normalise(word);
  if (!key) return false;
  if (/^[a-z0-9]/.test(key)) return hits(text, word);
  let re = wordPatterns.get(key);
  if (!re) {
    re = new RegExp(`(^|[^\\p{L}\\p{N}])${PREFIX}${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${SUFFIX}($|[^\\p{L}\\p{N}])`, "u");
    wordPatterns.set(key, re);
  }
  return re.test(text);
}
const countWords = (text: string, words: string[]) => words.filter((word) => hitsWord(text, word)).length;

/** Arabic-script letters: Arabic and Kurdish outlets here are local news. */
const ARABIC_SCRIPT = /[\u0600-\u06FF]/;

export type NewsRelevance = {
  /** False: not security news for Iraq and the Region. */
  relevant: boolean;
  /** Why it was hidden, for the label on a shown-anyway story. */
  reason?: "offTopic" | "noSecurity" | "learned" | "blocked";
};

export type RelevanceContext = {
  /** Places in Iraq the headline names (from `findPlaces`). */
  placesInIraq: number;
  /** The headline names Iraq, the Region or their forces. */
  inIraq: boolean;
  /** The headline names one of Iraq's neighbours or the region. */
  nearIraq?: boolean;
  /** Words admins blocked ("Words to exclude"): always hide. */
  blocked?: string[];
  /** The filter Harekar's own model learned (`story-model-train.ts`), when in use. */
  model?: FieldModel | null;
};

/** How sure the learned filter must be to overrule the rules. */
export const RELEVANCE_CONFIDENCE = 0.85;

/** The rules' answer alone (no blocked words, no model): used to test the model fairly. */
export function rulesRelevance(title: string, ctx: RelevanceContext): NewsRelevance {
  const text = normalise(title);
  const { security: securityWords, offTopic: offTopicWords } = filterLists();
  const security = countHits(text, securityWords);
  const offTopic = countWords(text, offTopicWords);
  const iraq = ctx.inIraq || ctx.placesInIraq > 0;
  if (offTopic > 0 && !(security >= 2 || (security >= 1 && iraq))) return { relevant: false, reason: "offTopic" };
  // Only English headlines: those come from international feeds as well;
  // an Arabic or Kurdish headline here is local news by its outlet.
  if (security === 0 && !iraq && !ctx.nearIraq && !ARABIC_SCRIPT.test(title)) return { relevant: false, reason: "noSecurity" };
  return { relevant: true };
}

/** The words the learned filter reads: the headline only. */
export function relevanceTokens(title: string): string[] {
  return normalise(title)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 2 && !/^\d+$/.test(w));
}

/**
 * Whether a headline is security news worth listing.
 *
 * - Off-topic words (shares, phones, sport, films…) hide a story unless it is
 *   clearly security news in Iraq too ("Explosion at Erbil stadium" stays).
 * - With no security word at all, an English story stays only when it is
 *   about Iraq, the Region or a neighbour; "Swedish ice hotel reopens" does not.
 * - Harekar's own learned filter, when switched on and sure, overrules both:
 *   it has seen which stories the team used and which they marked "Not useful".
 * - Words an admin blocked always hide.
 */
export function newsRelevance(title: string, ctx: RelevanceContext): NewsRelevance {
  const text = normalise(title);
  if ((ctx.blocked ?? []).some((word) => hits(text, word))) return { relevant: false, reason: "blocked" };
  const rules = rulesRelevance(title, ctx);
  if (ctx.model?.active) {
    const guess = predictField(ctx.model, relevanceTokens(title));
    if (guess && guess.confidence >= RELEVANCE_CONFIDENCE) {
      if (guess.value === "hide") return { relevant: false, reason: rules.relevant ? "learned" : rules.reason };
      if (guess.value === "keep") return { relevant: true };
    }
  }
  return rules;
}
