import type { GovernorateKey } from "@/lib/report-shape";
import { normalise } from "@/lib/keyword-match";
import { learnedPlaces } from "@/lib/learned";

/**
 * Where a piece of text is about: the governorates and towns it names, in
 * English, Arabic or Kurdish, with map coordinates for each. Shared by Ask
 * Harekar (reading a question) and the report auto-filing (reading a news
 * story).
 *
 * A story that names only a governorate is pinned at its capital (the
 * client's own convention: "Anbar" is Ramadi, 33.4258, 43.2994); one that
 * names a town is pinned at the town. Coordinates are town centres, to four
 * decimals — enough for a report map, not for navigation.
 *
 * Client-safe: plain data, no server imports.
 */

type Town = { area: string; lat: number; lng: number; aliases: string[] };
type Place = {
  /** Names of the governorate itself, any language. */
  names: string[];
  /** Where a governorate-only mention is pinned. */
  capital: { name: string; lat: number; lng: number };
  towns: Town[];
};

const t = (area: string, lat: number, lng: number, ...aliases: string[]): Town => ({ area, lat, lng, aliases });

export const PLACES: Record<GovernorateKey, Place> = {
  BAGHDAD: {
    names: ["baghdad", "بغداد", "بەغدا"],
    capital: { name: "Baghdad", lat: 33.3152, lng: 44.3661 },
    towns: [
      t("Green Zone", 33.308, 44.39, "green zone", "المنطقة الخضراء"),
      t("Karkh", 33.315, 44.365, "karkh", "الكرخ"),
      t("Rusafa", 33.335, 44.418, "rusafa", "الرصافة"),
      t("Sadr City", 33.394, 44.46, "sadr city", "مدينة الصدر"),
      t("Abu Ghraib", 33.29, 44.06, "abu ghraib", "أبو غريب"),
      t("Taji", 33.52, 44.27, "taji", "التاجي"),
      t("Tarmiyah", 33.673, 44.398, "tarmiyah", "tarmiya", "الطارمية"),
      t("Mahmudiyah", 33.06, 44.36, "mahmudiyah", "المحمودية"),
      t("Yusufiyah", 33.07, 44.24, "yusufiyah", "اليوسفية"),
    ],
  },
  WASIT: {
    names: ["wasit", "واسط"],
    capital: { name: "Kut", lat: 32.5128, lng: 45.8182 },
    towns: [t("Kut", 32.5128, 45.8182, "kut", "الكوت")],
  },
  SALAH_AL_DIN: {
    names: ["salah al-din", "salahuddin", "salah ad din", "saladin", "صلاح الدين", "سەلاحەدین"],
    capital: { name: "Tikrit", lat: 34.6071, lng: 43.6782 },
    towns: [
      t("Tikrit", 34.6071, 43.6782, "tikrit", "تكريت"),
      t("Samarra", 34.1959, 43.8857, "samarra", "سامراء"),
      t("Baiji", 34.9311, 43.487, "baiji", "بيجي"),
      t("Tuz Khurmatu", 34.88, 44.63, "tuz khurmatu", "tuz", "طوزخورماتو", "خورماتوو"),
      t("Balad", 34.0164, 44.1453, "balad", "بلد"),
      t("Dujail", 33.85, 44.24, "dujail", "الدجيل"),
      t("Shirqat", 35.51, 43.23, "shirqat", "الشرقاط"),
    ],
  },
  DIYALA: {
    names: ["diyala", "ديالى", "دیالە"],
    capital: { name: "Baqubah", lat: 33.7466, lng: 44.6437 },
    towns: [
      t("Baqubah", 33.7466, 44.6437, "baqubah", "baquba", "بعقوبة"),
      t("Khanaqin", 34.348, 45.385, "khanaqin", "خانقين", "خانەقین"),
      t("Muqdadiyah", 33.978, 44.937, "muqdadiyah", "المقدادية"),
      t("Jalawla", 34.27, 45.17, "jalawla", "جلولاء"),
    ],
  },
  ANBAR: {
    names: ["anbar", "الأنبار", "الانبار", "ئەنبار"],
    capital: { name: "Ramadi", lat: 33.4258, lng: 43.2994 },
    towns: [
      t("Ramadi", 33.4258, 43.2994, "ramadi", "الرمادي"),
      t("Fallujah", 33.35, 43.78, "fallujah", "falluja", "الفلوجة"),
      t("Hit", 33.637, 42.827, "re:Hit", "هيت"),
      t("Haditha", 34.139, 42.378, "haditha", "حديثة"),
      t("Al-Qaim", 34.39, 41.02, "qaim", "القائم"),
      t("Rutba", 33.0372, 40.2853, "rutba", "الرطبة"),
    ],
  },
  BABIL: {
    names: ["babil", "babylon", "بابل"],
    capital: { name: "Hillah", lat: 32.4637, lng: 44.4196 },
    towns: [
      t("Hillah", 32.4637, 44.4196, "hillah", "hilla", "الحلة"),
      t("Jurf al-Sakhar", 32.88, 44.12, "jurf al-sakhar", "جرف الصخر"),
    ],
  },
  KARBALA: { names: ["karbala", "kerbala", "كربلاء", "کەربەلا"], capital: { name: "Karbala", lat: 32.616, lng: 44.0249 }, towns: [] },
  NAJAF: {
    names: ["najaf", "النجف", "نەجەف"],
    capital: { name: "Najaf", lat: 32.0259, lng: 44.3462 },
    towns: [t("Kufa", 32.034, 44.401, "kufa", "الكوفة")],
  },
  QADISIYAH: {
    names: ["qadisiyah", "qadisiyyah", "القادسية"],
    capital: { name: "Diwaniyah", lat: 31.9929, lng: 44.9255 },
    towns: [t("Diwaniyah", 31.9929, 44.9255, "diwaniyah", "diwaniya", "الديوانية")],
  },
  MUTHANNA: {
    names: ["muthanna", "المثنى"],
    capital: { name: "Samawah", lat: 31.3099, lng: 45.28 },
    towns: [t("Samawah", 31.3099, 45.28, "samawah", "samawa", "السماوة")],
  },
  DHI_QAR: {
    names: ["dhi qar", "thi qar", "ذي قار"],
    capital: { name: "Nasiriyah", lat: 31.0439, lng: 46.2576 },
    towns: [t("Nasiriyah", 31.0439, 46.2576, "nasiriyah", "nasiriya", "الناصرية")],
  },
  MAYSAN: {
    names: ["maysan", "missan", "ميسان"],
    capital: { name: "Amarah", lat: 31.8356, lng: 47.144 },
    towns: [
      t("Amarah", 31.8356, 47.144, "amarah", "amara", "العمارة"),
      t("Qal'at Salih", 31.513, 47.269, "qalat salih", "qal'at salih", "قلعة صالح"),
    ],
  },
  BASRA: {
    names: ["basra", "basrah", "البصرة", "بەسرە"],
    capital: { name: "Basra", lat: 30.5085, lng: 47.7804 },
    towns: [
      t("Zubair", 30.389, 47.702, "zubair", "الزبير"),
      t("Umm Qasr", 30.036, 47.919, "umm qasr", "أم قصر"),
      t("Rumaila", 30.47, 47.35, "rumaila", "الرميلة"),
      t("Abu al-Khaseeb", 30.45, 48.0, "abu al-khaseeb", "ابو الخصيب"),
      t("Shatt al-Arab", 30.55, 47.85, "shatt al-arab", "شط العرب"),
    ],
  },
  NINAWA: {
    names: ["ninawa", "nineveh", "ninewa", "نينوى", "نەینەوا"],
    capital: { name: "Mosul", lat: 36.34, lng: 43.13 },
    towns: [
      t("Mosul", 36.34, 43.13, "mosul", "الموصل", "موسڵ", "موسل"),
      t("Sinjar", 36.32, 41.87, "sinjar", "shingal", "سنجار", "شنگال"),
      t("Tal Afar", 36.379, 42.448, "tal afar", "tel afar", "تلعفر"),
      t("Hamdaniya", 36.27, 43.38, "hamdaniya", "qaraqosh", "الحمدانية"),
      t("Bashiqa", 36.453, 43.35, "bashiqa", "بعشيقة"),
    ],
  },
  KIRKUK: {
    names: ["kirkuk", "كركوك", "کەرکووک"],
    capital: { name: "Kirkuk", lat: 35.4681, lng: 44.3922 },
    towns: [
      t("Hawija", 35.3256, 43.7697, "hawija", "الحويجة", "حەویجە"),
      t("Dibis", 35.65, 44.07, "dibis", "دبس"),
      t("Daquq", 35.14, 44.45, "daquq", "داقوق"),
    ],
  },
  ERBIL: {
    names: ["erbil", "arbil", "irbil", "hawler", "أربيل", "اربيل", "هەولێر"],
    capital: { name: "Erbil", lat: 36.1911, lng: 44.0092 },
    towns: [
      t("Koya", 36.0833, 44.6333, "koya", "koysinjaq", "كويه", "کۆیە"),
      t("Soran", 36.653, 44.544, "soran", "سوران", "سۆران"),
      t("Shaqlawa", 36.404, 44.322, "shaqlawa", "شقلاوة", "شەقڵاوە"),
      t("Makhmour", 35.776, 43.58, "makhmour", "مخمور", "مەخموور"),
      t("Khabat", 36.27, 43.67, "khabat", "خبات", "خەبات"),
      t("Choman", 36.637, 44.889, "choman", "چۆمان"),
      t("Sidakan", 36.797, 44.672, "sidakan", "سیدەکان"),
    ],
  },
  SULAYMANIYAH: {
    names: ["sulaymaniyah", "sulaimani", "sulaimaniyah", "slemani", "suli", "السليمانية", "سلێمانی"],
    capital: { name: "Sulaymaniyah", lat: 35.5613, lng: 45.4374 },
    towns: [
      t("Chamchamal", 35.53, 44.83, "chamchamal", "جمجمال", "چەمچەماڵ"),
      t("Ranya", 36.255, 44.883, "ranya", "رانية", "ڕانیە"),
      t("Penjwen", 35.624, 45.944, "penjwen", "بنجوين", "پێنجوێن"),
      t("Kalar", 34.629, 45.322, "kalar", "كلار", "کەلار"),
      t("Darbandikhan", 35.113, 45.689, "darbandikhan", "دربندیخان", "دەربەندیخان"),
      t("Garmian", 34.63, 45.32, "garmian", "گەرمیان", "كرميان"),
      t("Qaladze", 36.183, 45.115, "qaladze", "قەڵادزێ"),
      t("Khor Mor", 35.07, 44.86, "khor mor", "خور مور", "کۆرمۆر"),
    ],
  },
  DUHOK: {
    names: ["duhok", "dohuk", "dahuk", "دهوك", "دهۆک"],
    capital: { name: "Duhok", lat: 36.8669, lng: 42.9503 },
    towns: [
      t("Zakho", 37.144, 42.682, "zakho", "زاخو", "زاخۆ"),
      t("Amadiya", 37.092, 43.487, "amadiya", "amedi", "العمادية", "ئامێدی"),
      t("Akre", 36.741, 43.893, "akre", "aqrah", "عقرة", "ئاکرێ"),
      t("Semel", 36.858, 42.851, "semel", "sumel", "سميل", "سێمێل"),
    ],
  },
  HALABJA: { names: ["halabja", "حلبجة", "هەڵەبجە"], capital: { name: "Halabja", lat: 35.1778, lng: 45.9861 }, towns: [] },
};

/** The four governorates of the Kurdistan Region. */
export const KURDISTAN_GOVERNORATES: GovernorateKey[] = ["ERBIL", "SULAYMANIYAH", "DUHOK", "HALABJA"];

const LATIN = /^[a-z0-9]/;
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Where in normalised text a name appears, or -1. Latin names match from the
 * start of a word (a trailing "$" demands the whole word); Arabic-script
 * names anywhere, as prefixes attach to words; "re:" names use a place phrase
 * (see `PLACE_PHRASE`).
 */
/**
 * Towns whose English name is also a common English word ("Hit"): they count
 * only in a place phrase — "in Hit", "near Hit", "Hit district" — matched on
 * the original text, so "a US drone hit a fishing boat" is not Anbar.
 */
const PLACE_PHRASE: Record<string, RegExp> = {
  Hit: /(\b(in|near|of|from|at|outside|around|to|into|west of|east of|north of|south of)\s+Hit\b)|(\bHit\s+(district|town|city|area|county|subdistrict|in\s+Anbar|,\s*Anbar|,\s*western Anbar))/,
};

function mentions(text: string, name: string, raw = ""): number {
  if (name.startsWith("re:")) {
    const match = PLACE_PHRASE[name.slice(3)]?.exec(raw);
    return match ? match.index : -1;
  }
  const whole = name.endsWith("$");
  const key = normalise(whole ? name.slice(0, -1) : name);
  if (!key) return -1;
  if (LATIN.test(key)) {
    const tail = whole ? "(?=$|[^\\p{L}\\p{N}])" : "";
    const match = new RegExp(`(^|[^\\p{L}\\p{N}])${escape(key)}${tail}`, "u").exec(text);
    return match ? match.index : -1;
  }
  return text.indexOf(key);
}

export type PlaceHit = {
  governorate: GovernorateKey;
  /** The town named, or null when only the governorate was. */
  area: string | null;
  latitude: number;
  longitude: number;
  position: number;
};

/**
 * Every governorate the text names, directly or through one of its towns,
 * in the order they first appear — one hit per governorate. A town hit
 * carries the town as `area` and its coordinates; a governorate-only hit
 * carries the capital's coordinates.
 */
export function findPlaces(rawText: string): PlaceHit[] {
  const text = normalise(rawText);
  const hits: PlaceHit[] = [];
  const taught = learnedPlaces();
  for (const [key, place] of Object.entries(PLACES) as [GovernorateKey, Place][]) {
    let best: PlaceHit | null = null;
    // Places Harekar's analysts pinned by hand count as towns of their governorate.
    const towns: Town[] = [
      ...place.towns,
      ...taught.filter((p) => p.governorate === key).map((p) => ({ area: p.name, lat: p.lat, lng: p.lng, aliases: [p.name] })),
    ];
    for (const town of towns) {
      for (const alias of town.aliases) {
        const at = mentions(text, alias, rawText);
        if (at >= 0 && (!best || at < best.position)) {
          best = { governorate: key, area: town.area, latitude: town.lat, longitude: town.lng, position: at };
        }
      }
    }
    if (!best) {
      // A town is the more useful hit; the governorate name is used only when
      // no town in it was named at all.
      for (const name of place.names) {
        const at = mentions(text, name);
        if (at >= 0 && (!best || at < best.position)) {
          best = {
            governorate: key,
            area: null,
            latitude: place.capital.lat,
            longitude: place.capital.lng,
            position: at,
          };
        }
      }
    }
    if (best) hits.push(best);
  }
  return hits.sort((a, b) => a.position - b.position);
}

/** The capital pin for a governorate chosen by hand without coordinates. */
export function capitalOf(governorate: GovernorateKey) {
  return PLACES[governorate].capital;
}

/**
 * Places outside Iraq that a regional news feed often reports on. A story
 * that names one of these and no place in Iraq is about somewhere else:
 * it gets no pin on the Iraq map and is marked "Outside Iraq".
 */
const FOREIGN_NAMES = [
  "iran", "iranian", "tehran", "hormuz", "persian gulf", "gulf of oman", "lebanon", "lebanese", "beirut", "hezbollah",
  "syria", "syrian", "damascus", "aleppo", "idlib", "raqqa", "deir ez-zor", "deir ezzor", "hasakah", "qamishli",
  "saudi", "riyadh", "jeddah", "yemen", "yemeni", "houthi", "houthis", "sanaa", "red sea", "israel", "israeli",
  "gaza", "tel aviv", "jerusalem", "west bank", "turkey", "turkiye", "türkiye", "ankara", "istanbul", "kuwait",
  "jordan", "amman", "oman", "muscat", "uae", "emirates", "dubai", "abu dhabi", "qatar", "doha", "bahrain", "egypt",
  "cairo", "ukraine", "russia", "moscow", "washington", "europe", "china", "beijing",
  "إيران", "طهران", "لبنان", "بيروت", "سوريا", "دمشق", "السعودية", "اليمن", "الحوثي", "إسرائيل", "غزة", "تركيا", "الكويت", "الأردن",
  "ئێران", "تاران", "سووریا", "تورکیا", "لوبنان",
];

/** Words that tie a story to Iraq even when it names no town. */
const IRAQ_NAMES = [
  "iraq", "iraqi", "kurdistan", "kurdish", "krg", "kri", "peshmerga", "pmf", "hashd", "asayish",
  "العراق", "عراقي", "كردستان", "الحشد", "البيشمركة", "عێراق", "کوردستان", "پێشمەرگە",
];

/**
 * True when a story is about somewhere abroad: its headline names a place
 * outside Iraq, and neither names Iraq or the Region nor any place in Iraq
 * appears in the story. "Iraq's FM meets Iranian envoy" stays in Iraq.
 */
export function isOutsideIraq(headline: string, placesInIraq: number): boolean {
  if (placesInIraq > 0) return false;
  const text = normalise(headline);
  if (IRAQ_NAMES.some((name) => mentions(text, name) >= 0)) return false;
  return FOREIGN_NAMES.some((name) => mentions(text, name) >= 0);
}

/** True when the text names Iraq, the Region or one of their forces (no town needed). */
export function mentionsIraq(rawText: string): boolean {
  const text = normalise(rawText);
  return IRAQ_NAMES.some((name) => mentions(text, name) >= 0);
}

/** Iraq's neighbours and the region's other players, for "is this regional news". */
const NEAR_NAMES = [
  "iran", "iranian", "tehran", "syria", "syrian", "damascus", "turkey", "turkish", "turkiye", "türkiye", "ankara",
  "saudi", "kuwait", "jordan", "lebanon", "hezbollah", "israel", "israeli", "gaza", "yemen", "houthi", "gulf",
  "kurd", "kurdish", "middle east",
];

/** True when the text names Iraq's neighbours or the region (not Iraq itself). */
export function mentionsNearIraq(rawText: string): boolean {
  const text = normalise(rawText);
  return NEAR_NAMES.some((name) => mentions(text, name) >= 0);
}

/** The area label of a story about somewhere outside Iraq. */
export const OUTSIDE_IRAQ = "Outside Iraq";
