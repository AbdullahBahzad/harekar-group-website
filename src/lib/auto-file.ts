import type {
  EventClassification,
  EventPlace,
  EventSeverity,
  GovernorateKey,
  Region,
  ReportCategory,
  ReportNewsItem,
} from "@/lib/report-shape";
import { hits, normalise } from "@/lib/keyword-match";
import { KURDISTAN_GOVERNORATES, findPlaces } from "@/lib/places";

/**
 * Files a news story for the daily report without an AI service: where it
 * happened, which of the report's five sections it belongs to, what kind of
 * event it is, how serious, and a short summary — all read from the words
 * in its headline and text. The analyst reviews every field before saving;
 * these are starting values, not decisions.
 *
 * Client-safe, so the console's "Auto-fill" button can re-run it on edited
 * text without a round trip.
 */

type Rule<T extends string> = { value: T; words: string[] };

/**
 * Event types, most specific first: the rule with the highest score wins, and
 * on a tie the earlier (more specific) one. A suicide car bomb is SVBIED, not
 * IED; an arrest of kidnappers is still an arrest. Words ending in "$" must
 * match whole.
 */
const CLASSIFICATION_RULES: Rule<EventClassification>[] = [
  { value: "SVBIED", words: ["suicide car bomb", "suicide car-bomb", "suicide vehicle", "vbied", "سيارة مفخخة يقودها انتحاري"] },
  { value: "SVEST", words: ["suicide vest", "suicide belt", "explosive vest", "explosive belt", "suicide bomber", "حزام ناسف", "انتحاري"] },
  { value: "PBIED", words: ["person-borne", "pbied"] },
  { value: "BBIED", words: ["body-borne", "body borne", "bbied"] },
  { value: "UVIED", words: ["sticky bomb", "magnetic bomb", "under-vehicle", "under vehicle", "lasqa", "عبوة لاصقة", "لاصقة"] },
  { value: "AVIED", words: ["anti-vehicle", "avied", "car bomb", "vehicle bomb", "booby-trapped car", "سيارة مفخخة", "ئۆتۆمبێلی بۆمبڕێژکراو"] },
  { value: "APIED", words: ["anti-personnel", "apied", "landmine", "land mine", "لغم", "مین"] },
  { value: "EFP", words: ["explosively formed", "efp"] },
  { value: "EOD", words: ["defuse", "defused", "bomb squad", "disposal team", "dismantle", "dismantled an explosive", "bomb disposal", "unexploded", "ordnance", "uxo", "mine clearance", "تفكيك", "إبطال مفعول", "مخلفات حربية", "پاککردنەوەی مین"] },
  { value: "IED", words: ["ied", "roadside bomb", "improvised explosive", "explosive device", "bomb", "explosion", "blast", "detonat", "عبوة", "عبوة ناسفة", "انفجار", "تفجير", "بۆمب", "تەقینەوە"] },
  { value: "CPX", words: ["complex attack", "coordinated attack", "multiple attackers", "هجوم منسق", "هێرشی هاوکات"] },
  { value: "SAFIRE", words: ["surface-to-air", "anti-aircraft", "shot down", "air defence", "air defense", "دفاع جوي", "اسقاط"] },
  { value: "ATGW", words: ["anti-tank missile", "guided missile", "kornet", "atgm", "atgw", "صاروخ موجه"] },
  { value: "RPG", words: ["rpg", "rocket-propelled", "rocket propelled", "قاذفة", "آر بي جي"] },
  { value: "IRL", words: ["improvised rocket", "rocket launcher", "launch pad", "منصة صواريخ"] },
  { value: "IDF", words: ["mortar", "mortars", "rocket attack", "rockets", "katyusha", "shelling", "artillery", "drone strike", "drone attack", "drones", "drone", "airstrike", "air strike", "missile", "هاون", "قصف", "صاروخ", "صواريخ", "مسيرة", "طائرة مسيرة", "بۆردومان", "درۆن", "مووشەک"] },
  { value: "HMG", words: ["heavy machine gun", "machine-gun", "machine gun", "dshk", "رشاش ثقيل"] },
  { value: "HG", words: ["hand grenade", "grenade", "قنبلة يدوية", "رمانة", "نارنجۆک"] },
  { value: "DBS", words: ["drive-by", "drive by shooting", "from a car", "من سيارة مسرعة"] },
  { value: "SAF", words: ["gunfire", "gunmen", "gunman", "shooting", "shot dead", "opened fire", "small arms", "armed clash", "clashes", "firefight", "اطلاق نار", "إطلاق نار", "مسلحين", "اشتباك", "تەقەکردن", "چەکدار"] },
  { value: "C_PERS", words: ["kidnap", "abduct", "hostage", "captured", "taken captive", "اختطاف", "خطف", "مختطف", "أسر", "ڕفاندن", "ڕفێنرا"] },
  { value: "ARREST", words: ["arrest", "detain", "apprehend", "custody", "nabbed", "اعتقال", "القبض", "احتجاز", "دەستگیر", "گیرا"] },
  { value: "RTA", words: ["traffic accident", "road accident", "car accident", "collision", "crash", "overturn", "حادث سير", "تصادم", "ڕووداوی هاتووچۆ", "پێکدادانی ئۆتۆمبێل"] },
  { value: "PROTEST", words: ["protest", "demonstrat", "sit-in", "rally", "احتجاج", "تظاهر", "اعتصام", "خۆپیشاندان", "مانگرتن"] },
  { value: "NATURAL_DISASTER", words: ["earthquake", "flood", "storm", "wildfire", "landslide", "drought", "dust storm", "زلزال", "فيضان", "سيول", "عاصفة", "بوومەلەرزە", "لافاو", "ڕەشەبا"] },
  { value: "POLITICAL", words: ["parliament", "election", "minister", "government", "cabinet", "governor$", "president", "party", "kdp", "puk", "agreement", "talks", "برلمان", "انتخابات", "وزير", "حكومة", "محافظ", "پەرلەمان", "هەڵبژاردن", "وەزیر", "حکومەت", "پارێزگار"] },
];

/** Event types that always file under Security Developments. */
const SECURITY_TYPES: EventClassification[] = [
  "IED", "AVIED", "APIED", "UVIED", "EFP", "SVBIED", "PBIED", "BBIED", "SVEST", "SAF", "DBS", "HMG",
  "HG", "RPG", "ATGW", "IDF", "IRL", "SAFIRE", "CPX", "C_PERS", "EOD", "ARREST", "PROTEST",
];
/** Event types that affect communities rather than security as such. */
const LOCAL_TYPES: EventClassification[] = ["NATURAL_DISASTER", "RTA"];

const SECTION_RULES: Rule<ReportCategory>[] = [
  { value: "SECURITY", words: ["security", "isis", "daesh", "pkk", "pmf", "militia", "militant", "terror", "police", "asayish", "checkpoint", "border guard", "الأمن", "داعش", "الحشد", "إرهاب", "الشرطة", "ئاسایش", "تیرۆر", "پۆلیس"] },
  { value: "MINISTERIAL", words: ["ministry", "minister", "ministerial", "وزارة", "وزير", "وەزارەت", "وەزیر"] },
  { value: "ECONOMIC", words: ["oil", "gas", "economy", "economic", "budget", "salary", "salaries", "investment", "market", "trade", "export", "dinar", "electricity", "flight", "flights", "airline", "airport", "kerosene", "fuel", "نفط", "اقتصاد", "موازنة", "رواتب", "تجارة", "نەوت", "ئابووری", "مووچە", "بازرگانی"] },
  { value: "GOVERNANCE_POLITICAL", words: ["parliament", "election", "government", "cabinet", "council", "governor$", "prime minister", "president", "political", "party", "decree", "law$", "برلمان", "انتخابات", "حكومة", "مجلس", "محافظ", "قانون", "پەرلەمان", "هەڵبژاردن", "حکومەت", "ئەنجومەن", "یاسا"] },
  { value: "LOCAL_INTERNATIONAL", words: ["embassy", "consulate", "united nations", "unami", "ngo", "foreign", "international", "company", "companies", "community", "residents", "villagers", "displaced", "سفارة", "قنصلية", "الأمم المتحدة", "منظمة", "شركة", "النازحين", "باڵیۆزخانە", "نەتەوە یەکگرتووەکان", "ڕێکخراو", "کۆمپانیا", "ئاوارە"] },
];

const HIGH_WORDS = ["killed", "dead", "death toll", "deaths", "bodies", "massacre", "suicide", "explosion", "ied", "car bomb", "drone strike", "airstrike", "missile", "rocket attack", "kidnap", "hostage", "isis attack", "قتلى", "مقتل", "انفجار", "مسيرة", "صاروخ", "اختطاف", "کوژرا", "کوژران", "تەقینەوە", "ڕفاندن"];
const MEDIUM_WORDS = ["injured", "wounded", "arrest", "clash", "protest", "demonstrat", "fire", "accident", "attack", "shooting", "gunfire", "threat", "bomb", "ied", "roadside", "mortar", "shell", "rocket", "grenade", "kidnap", "abduct", "جرحى", "إصابة", "اعتقال", "اشتباك", "احتجاج", "حريق", "حادث", "بریندار", "دەستگیر", "پێکدادان", "خۆپیشاندان", "ئاگر"];

/**
 * Whether normalised text contains a rule word. English words match from the
 * start of a word, so "ied" does not fire on "carried" nor "oil" on
 * "turmoil"; a word ending in "$" must match whole ("governor$" is not
 * "governorate").
 */
function contains(text: string, word: string): boolean {
  if (word.endsWith("$")) {
    const key = normalise(word.slice(0, -1));
    return new RegExp(`(^|[^\\p{L}\\p{N}])${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u").test(text);
  }
  return hits(text, word);
}

function hitCount(text: string, words: string[]): number {
  return words.reduce((n, word) => n + (contains(text, word) ? 1 : 0), 0);
}

/**
 * The rule with the highest score, where a word in the headline counts
 * twice: the headline says what the story is about, while the body often
 * mentions officials, places and context that are beside the point.
 */
function bestRule<T extends string>(headline: string, body: string, rules: Rule<T>[]): T | null {
  let best: T | null = null;
  let bestScore = 0;
  for (const rule of rules) {
    const score = 2 * hitCount(headline, rule.words) + hitCount(body, rule.words);
    if (score > bestScore) {
      best = rule.value;
      bestScore = score;
    }
  }
  return best;
}

/** The first one or two sentences, for the Kurdistan short summaries. */
export function firstSentences(body: string, count = 2): string {
  const flat = body.replace(/\s+/g, " ").trim();
  const sentences = flat.match(/[^.!?؟]+[.!?؟]+(\s|$)/g);
  const picked = sentences ? sentences.slice(0, count).join("").trim() : flat;
  return picked.length > 320 ? `${picked.slice(0, 317).trimEnd()}…` : picked;
}

/** The Region named without a governorate: "Kurdistan", "KRI", "KRG". */
const KURDISTAN_WORDS = ["kurdistan", "kri", "krg", "كردستان", "کوردستان", "هەرێمی کوردستان", "اقليم"];

export type AutoFiling = Pick<
  ReportNewsItem,
  | "category"
  | "classification"
  | "severity"
  | "governorate"
  | "area"
  | "latitude"
  | "longitude"
  | "places"
  | "shortSummary"
> & { region?: Region };

/**
 * Suggested filing for one story. The headline weighs more than the body:
 * it is matched twice, so a story headlined "Drone strike near Koya" is an
 * attack in Erbil even if its last paragraph mentions Baghdad.
 */
export function autoFile(title: string, body: string): AutoFiling {
  const headline = normalise(title);
  const story = normalise(body);
  const text = `${headline} ${story}`;

  // Disposal outranks everything else: "bomb squad defuses explosive device"
  // is an EOD story, however many explosive words it also contains.
  const eod = CLASSIFICATION_RULES.find((rule) => rule.value === "EOD")!;
  const classification =
    hitCount(headline, eod.words) + hitCount(story, eod.words) > 0
      ? "EOD"
      : (bestRule(headline, story, CLASSIFICATION_RULES) ?? "GENERAL");
  const category: ReportCategory = SECURITY_TYPES.includes(classification)
    ? "SECURITY"
    : LOCAL_TYPES.includes(classification)
      ? "LOCAL_INTERNATIONAL"
      : bestRule(headline, story, SECTION_RULES) ??
      (classification === "POLITICAL" ? "GOVERNANCE_POLITICAL" : "LOCAL_INTERNATIONAL");

  const severity: EventSeverity =
    hitCount(text, HIGH_WORDS) > 0 ? "HIGH" : hitCount(text, MEDIUM_WORDS) > 0 ? "MEDIUM" : "LOW";

  // Places: every place the headline names, else every place in the body —
  // two places in one story become two pins. A named town comes first: in
  // "Baghdad probes Khor Mor attack" the event is at Khor Mor, and the
  // capital is only where the reaction came from.
  const inTitle = findPlaces(title);
  const placeHits = inTitle.length > 0 ? inTitle : findPlaces(body);
  const ordered = [...placeHits.filter((hit) => hit.area), ...placeHits.filter((hit) => !hit.area)];
  const places: EventPlace[] = ordered.slice(0, 6).map((hit) => ({
    governorate: hit.governorate,
    area: hit.area,
    latitude: hit.latitude,
    longitude: hit.longitude,
  }));
  const place = places[0] ?? null;
  const governorate: GovernorateKey | null = place?.governorate ?? null;

  return {
    category,
    classification,
    severity,
    governorate,
    area: place?.area ?? null,
    latitude: place?.latitude ?? null,
    longitude: place?.longitude ?? null,
    places,
    shortSummary: firstSentences(body) || null,
    ...(governorate
      ? { region: KURDISTAN_GOVERNORATES.includes(governorate) ? "KURDISTAN" : "IRAQ" }
      : KURDISTAN_WORDS.some((word) => hits(headline, word))
        ? { region: "KURDISTAN" as const }
        : {}),
  };
}
