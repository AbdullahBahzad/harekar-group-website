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
import { extractCasualties } from "@/lib/casualties";
import { learnedTypeWords, significantWords } from "@/lib/learned";
import { modelSuggestion } from "@/lib/story-model";
import { editedWords, ruleWordsVersion } from "@/lib/rule-words";
import { KURDISTAN_GOVERNORATES, OUTSIDE_IRAQ, findPlaces, isOutsideIraq } from "@/lib/places";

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
  { value: "ARREST", words: ["arrest", "detain", "apprehend", "custody", "nabbed", "اعتقال", "القبض", "احتجاز", "دەستگیر", "گیرا$", "گیران$"] },
  { value: "RTA", words: ["traffic accident", "road accident", "car accident", "collision", "crash", "overturn", "حادث سير", "تصادم", "ڕووداوی هاتووچۆ", "پێکدادانی ئۆتۆمبێل"] },
  { value: "PROTEST", words: ["protest", "demonstrat", "sit-in", "rally", "احتجاج", "تظاهر", "اعتصام", "خۆپیشاندان", "مانگرتن"] },
  { value: "NATURAL_DISASTER", words: ["earthquake", "flood", "storm", "wildfire", "landslide", "drought", "dust storm", "زلزال", "فيضان", "سيول", "عاصفة", "بوومەلەرزە", "لافاو", "ڕەشەبا"] },
];

/**
 * Every other acronym on the report's ACRONYMS page (ISIS, PKK, PMF, CP, IDP,
 * KIA …), so a fetched story is tagged with one whenever it names one. Tried
 * only when none of the incident types above match: "ISIS IED kills two" is
 * an IED, while "ISIS cell spotted near Makhmour" is ISIS. Bare short forms
 * that are also English words (AT, AO, IS, CP, SF) are matched only by their
 * spelled-out names.
 */
const ACRONYM_RULES: Rule<EventClassification>[] = [
  { value: "AQIZAM", words: ["aqizam", "al qaida associated", "al-qaida associated"] },
  { value: "AO", words: ["area of operations$"] },
  { value: "APC", words: ["armored personnel carrier", "armoured personnel carrier", "apc$", "apcs$", "مدرعة", "مدرعات"] },
  { value: "AQ", words: ["al-qaeda", "al qaeda", "al-qaida", "al qaida", "القاعدة"] },
  { value: "AT", words: ["anti-tank mine", "anti-tank$"] },
  { value: "BXP", words: ["border crossing", "border gate", "crossing point", "bxp$", "منفذ حدودي", "معبر", "خاڵی سنووری"] },
  { value: "CP", words: ["checkpoint", "check point", "سيطرة", "نقطة تفتيش", "بازگە"] },
  { value: "CLC", words: ["concerned local citizens", "sahwa", "awakening council", "الصحوة"] },
  { value: "COP", words: ["chief of police", "police chief", "police commander", "قائد الشرطة", "مدير شرطة", "بەڕێوەبەری پۆلیس"] },
  { value: "CET", words: ["convoy escort", "convoy", "escort team", "رتل", "کاروان"] },
  { value: "DOD", words: ["department of defense", "pentagon"] },
  { value: "DOS", words: ["department of state", "state department"] },
  { value: "ECP", words: ["entry control point", "entry point", "main gate", "ecp$"] },
  { value: "FOM", words: ["freedom of movement", "road closure", "road closed", "roads closed", "curfew", "حظر تجوال", "قطع الطريق", "ڕێگا داخرا"] },
  { value: "GOI", words: ["government of iraq", "iraqi government", "federal government", "baghdad government", "الحكومة العراقية", "الحكومة الاتحادية", "حکومەتی عێراق", "حکومەتی فیدراڵ"] },
  { value: "HCN", words: ["host country national", "local staff", "local employee"] },
  { value: "HME", words: ["home made explosive", "homemade explosive", "home-made explosive", "hme$", "متفجرات محلية الصنع"] },
  { value: "HVT", words: ["high value target", "high-value target", "senior leader", "senior commander", "wali$", "emir$", "قيادي", "والي", "امير"] },
  { value: "IDP", words: ["displaced", "idp$", "idps$", "camp for", "النازحين", "نازحين", "ئاوارە"] },
  { value: "IOC", words: ["oil company", "oil companies", "oil field", "oilfield", "gas field", "dno$", "hkn$", "gulf keystone", "dana gas", "genel", "نفطية", "حقل", "کێڵگەی نەوت"] },
  { value: "IS", words: ["islamic state"] },
  { value: "ISIS", words: ["isis", "daesh", "داعش", "دەعش"] },
  { value: "IA", words: ["iraqi army", "الجيش العراقي", "سوپای عێراق"] },
  { value: "ISF", words: ["iraqi security forces", "security forces", "federal police", "counter-terrorism service", "cts$", "القوات الامنية", "الشرطة الاتحادية", "جهاز مكافحة الارهاب"] },
  { value: "ISIL", words: ["isil", "islamic state in iraq and the levant", "islamic state of iraq and the levant"] },
  { value: "IZ", words: ["international zone", "green zone", "المنطقة الخضراء", "ناوچەی سەوز"] },
  { value: "KIA", words: ["killed in action", "soldier killed", "soldiers killed", "martyred", "استشهد", "شهيد", "شەهید"] },
  { value: "MIA", words: ["missing in action", "went missing", "missing$", "مفقود", "ون بوو"] },
  { value: "MOD", words: ["ministry of defense", "ministry of defence", "defense ministry", "defence ministry", "وزارة الدفاع", "وەزارەتی بەرگری"] },
  { value: "MOI", words: ["ministry of interior", "interior ministry", "وزارة الداخلية", "وەزارەتی ناوخۆ"] },
  { value: "MOO", words: ["ministry of oil", "oil ministry", "وزارة النفط", "وەزارەتی نەوت"] },
  { value: "MOT", words: ["ministry of transport", "transport ministry", "وزارة النقل", "وەزارەتی گواستنەوە"] },
  { value: "MSR", words: ["main supply route", "highway", "motorway", "main road", "erbil-kirkuk road", "طريق دولي", "الطريق السريع", "ڕێگای سەرەکی"] },
  { value: "NGO", words: ["ngo$", "ngos$", "non-governmental", "humanitarian organisation", "humanitarian organization", "aid group", "منظمة", "ڕێکخراو"] },
  { value: "OCG", words: ["organized crime", "organised crime", "smuggling", "smuggler", "drug trafficking", "drugs", "narcotics", "gang$", "تهريب", "مخدرات", "عصابة", "قاچاخ", "ماددەی هۆشبەر"] },
  { value: "OPF", words: ["oil protection force", "oil police", "energy police", "شرطة النفط", "حماية المنشآت النفطية"] },
  { value: "PMF", words: ["pmf$", "popular mobilization", "popular mobilisation", "hashd", "kataib", "kata'ib", "militia", "الحشد", "حشد", "حەشد"] },
  { value: "POI", words: ["point of impact", "impact site", "landed in", "fell in", "fell on", "سقط", "سقوط", "کەوتە"] },
  { value: "POO", words: ["point of origin", "launched from", "fired from", "اطلقت من", "انطلقت من"] },
  { value: "PSC", words: ["private security company", "security company", "private security"] },
  { value: "PSD", words: ["private security detail", "bodyguard", "bodyguards", "protection detail", "حماية شخصية", "پاسەوان"] },
  { value: "PJAK", words: ["pjak", "party of free life", "بيجاك", "پژاک"] },
  { value: "PKK", words: ["pkk", "kurdistan workers", "العمال الكردستاني", "پەکەکە", "پ ک ک"] },
  { value: "SF", words: ["special forces", "commando", "commandos", "counter-terrorism unit", "القوات الخاصة", "هێزە تایبەتەکان"] },
  { value: "TCP", words: ["traffic control point", "traffic police", "شرطة المرور", "پۆلیسی هاتووچۆ"] },
  { value: "VCP", words: ["vehicle checkpoint", "vehicle check point", "vehicle search", "vcp$"] },
];

/** Politics, tried last so a ministry or party named in passing does not outrank a type above. */
const POLITICAL_RULE: Rule<EventClassification>[] = [
  { value: "POLITICAL", words: ["parliament", "election", "minister", "government", "cabinet", "governor$", "president", "party", "kdp", "puk", "agreement", "talks", "برلمان", "انتخابات", "وزير", "حكومة", "محافظ", "پەرلەمان", "هەڵبژاردن", "وەزیر", "حکومەت", "پارێزگار"] },
];

/** Event types that always file under Security Developments. */
const SECURITY_TYPES: EventClassification[] = [
  "IED", "AVIED", "APIED", "UVIED", "EFP", "SVBIED", "PBIED", "BBIED", "SVEST", "SAF", "DBS", "HMG",
  "HG", "RPG", "ATGW", "IDF", "IRL", "SAFIRE", "CPX", "C_PERS", "EOD", "ARREST", "PROTEST",
  "AQIZAM", "AQ", "AT", "APC", "BXP", "CP", "CLC", "COP", "CET", "ECP", "HME", "HVT", "IS", "ISIS", "IA",
  "ISF", "ISIL", "IZ", "KIA", "MIA", "OCG", "OPF", "PMF", "POI", "POO", "PSC", "PSD", "PJAK", "PKK", "SF", "TCP", "VCP",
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

/*
 * The lists as the admin edited them (Sources → Word rules, `rule-words.ts`),
 * rebuilt only when the changes do.
 */
const editedCache = new Map<unknown, { version: number; value: unknown }>();
function edited<T>(source: unknown, build: () => T): T {
  const version = ruleWordsVersion();
  const hit = editedCache.get(source);
  if (hit && hit.version === version) return hit.value as T;
  const value = build();
  editedCache.set(source, { version, value });
  return value;
}
const editedRules = <T extends string>(prefix: string, rules: Rule<T>[]): Rule<T>[] =>
  edited(rules, () => rules.map((rule) => ({ value: rule.value, words: editedWords(`${prefix}:${rule.value}`, rule.words) })));
const editedList = (list: string, words: string[]): string[] => edited(words, () => editedWords(list, words));

/** Every word list the rules use, as built in, for the Word rules panel. */
export function builtInRuleLists(): { key: string; group: "type" | "category" | "severity"; value: string; words: string[] }[] {
  return [
    ...[...CLASSIFICATION_RULES, ...ACRONYM_RULES, ...POLITICAL_RULE].map((rule) => ({
      key: `type:${rule.value}`,
      group: "type" as const,
      value: rule.value,
      words: rule.words,
    })),
    ...SECTION_RULES.map((rule) => ({ key: `category:${rule.value}`, group: "category" as const, value: rule.value, words: rule.words })),
    { key: "severity:HIGH", group: "severity", value: "HIGH", words: HIGH_WORDS },
    { key: "severity:MEDIUM", group: "severity", value: "MEDIUM", words: MEDIUM_WORDS },
  ];
}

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

/** The event type the analysts' corrections point to for this headline, if any. */
function learnedType(title: string): { value: EventClassification; words: number } | null {
  const taught = learnedTypeWords();
  if (taught.size === 0) return null;
  const votes = new Map<EventClassification, number>();
  for (const word of significantWords(title)) {
    const value = taught.get(word);
    if (value) votes.set(value, (votes.get(value) ?? 0) + 1);
  }
  let best: { value: EventClassification; words: number } | null = null;
  for (const [value, words] of votes) if (!best || words > best.words) best = { value, words };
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
  const classificationRules = editedRules("type", CLASSIFICATION_RULES);
  const acronymRules = editedRules("type", ACRONYM_RULES);
  const eod = classificationRules.find((rule) => rule.value === "EOD")!;
  const incident =
    hitCount(headline, eod.words) + hitCount(story, eod.words) > 0
      ? "EOD"
      : bestRule(headline, story, classificationRules);
  const builtIn =
    incident ??
    // An acronym in the headline says what the story is about; one only in
    // the body ("… border crossings") is context, so politics comes first.
    bestRule(headline, "", acronymRules) ??
    bestRule(headline, story, editedRules("type", POLITICAL_RULE)) ??
    bestRule(headline, story, acronymRules) ??
    "GENERAL";
  // What Harekar's analysts taught it (`learned.ts`): it decides when two or
  // more taught words agree, or when no incident word was found at all.
  const taught = learnedType(title);
  const byRules: EventClassification = taught && (taught.words >= 2 || !incident) ? taught.value : builtIn;
  // Harekar's own trained model (`story-model.ts`), when it is switched on and sure.
  const classification = (modelSuggestion("classification", title, body) as EventClassification | null) ?? byRules;
  const categoryByRules: ReportCategory = SECURITY_TYPES.includes(classification)
    ? "SECURITY"
    : LOCAL_TYPES.includes(classification)
      ? "LOCAL_INTERNATIONAL"
      : bestRule(headline, story, editedRules("category", SECTION_RULES)) ??
      (classification === "POLITICAL" ? "GOVERNANCE_POLITICAL" : "LOCAL_INTERNATIONAL");
  const category = (modelSuggestion("category", title, body) as ReportCategory | null) ?? categoryByRules;

  // Casualty figures settle it: anyone killed is High, anyone injured at least Medium.
  const casualties = extractCasualties(title, body);
  const severity: EventSeverity =
    casualties.killed > 0 || hitCount(text, editedList("severity:HIGH", HIGH_WORDS)) > 0
      ? "HIGH"
      : casualties.injured > 0 || hitCount(text, editedList("severity:MEDIUM", MEDIUM_WORDS)) > 0
        ? "MEDIUM"
        : "LOW";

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
  // A story about somewhere abroad gets no pin on the Iraq map.
  const abroad = !place && isOutsideIraq(title, placeHits.length);

  return {
    category,
    classification,
    severity,
    governorate,
    area: place?.area ?? (abroad ? OUTSIDE_IRAQ : null),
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
