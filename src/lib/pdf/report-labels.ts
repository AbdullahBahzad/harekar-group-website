import { placesOf } from "@/lib/report-geo";
import type {
  EventClassification,
  EventSeverity,
  GovernorateKey,
  ReportCategory,
  ReportRegion,
  ReportNewsItem,
} from "@/lib/report-shape";

/**
 * English wording and colours for report PDFs. The PDFs go to clients in
 * English whatever language the console runs in, so these are not translated.
 */

/** Section headings, worded as in the client's reporting spec. */
export const CATEGORY_HEADING: Record<ReportCategory, string> = {
  SECURITY: "Security Developments",
  ECONOMIC: "Economic Developments",
  MINISTERIAL: "Ministerial Activities",
  GOVERNANCE_POLITICAL: "Governance and Political Activities",
  LOCAL_INTERNATIONAL: "Local and International Interests",
};

/** The Daily report's only section titles — see `REPORT_REGIONS`. */
export const REPORT_REGION_HEADING: Record<ReportRegion, string> = {
  KURDISTAN_REGION: "Kurdistan Region of Iraq",
  IRAQ_NORTH: "Iraq North",
  IRAQ_WIDE: "Iraq Wide",
};

/** Heading for events filed before categories existed. */
export const UNCATEGORISED_HEADING = "General";

/**
 * One colour per section, for the PDF (white page) — map pins, section bars,
 * number badges. Slots 1, 2, 3, 7, 5 of the dataviz reference palette, in an
 * order that passed its colour-blindness and contrast checks. Red, amber and
 * green are left out on purpose: those mean severity on this site.
 */
export const CATEGORY_COLOR: Record<ReportCategory, string> = {
  SECURITY: "#2a78d6",
  ECONOMIC: "#eb6834",
  MINISTERIAL: "#1baf7a",
  GOVERNANCE_POLITICAL: "#6250d6",
  LOCAL_INTERNATIONAL: "#e87ba4",
};
export const UNCATEGORISED_COLOR = "#77736a";

/** The same five hues, stepped for the portal's dark background (validated on #0b0b0b). */
export const CATEGORY_COLOR_DARK: Record<ReportCategory, string> = {
  SECURITY: "#3987e5",
  ECONOMIC: "#d95926",
  MINISTERIAL: "#199e70",
  GOVERNANCE_POLITICAL: "#9085e9",
  LOCAL_INTERNATIONAL: "#d55181",
};
export const UNCATEGORISED_COLOR_DARK = "#8a8679";

export function categoryColor(category: ReportCategory | null | undefined): string {
  return category ? CATEGORY_COLOR[category] : UNCATEGORISED_COLOR;
}

export function categoryColorDark(category: ReportCategory | null | undefined): string {
  return category ? CATEGORY_COLOR_DARK[category] : UNCATEGORISED_COLOR_DARK;
}

export const SEVERITY_LABEL: Record<EventSeverity, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
};

export const CLASSIFICATION_LABEL: Record<EventClassification, string> = {
  IED: "IED",
  AVIED: "AVIED",
  APIED: "APIED",
  UVIED: "UVIED",
  EFP: "EFP",
  SVBIED: "SVBIED",
  PBIED: "PBIED",
  BBIED: "BBIED",
  SVEST: "SVEST",
  SAF: "SAF",
  DBS: "DBS",
  HMG: "HMG",
  HG: "HG",
  RPG: "RPG",
  ATGW: "ATGW",
  IDF: "IDF",
  IRL: "IRL",
  SAFIRE: "SAFIRE",
  CPX: "CPX",
  RTA: "RTA",
  C_PERS: "C-PERS",
  EOD: "EOD",
  AQIZAM: "AQIZAM",
  AO: "AO",
  APC: "APC",
  AQ: "AQ",
  AT: "AT",
  BXP: "BXP",
  CP: "CP",
  CLC: "CLC",
  COP: "CoP",
  CET: "CET",
  DOD: "DoD",
  DOS: "DoS",
  ECP: "ECP",
  FOM: "FoM",
  GOI: "GoI",
  HCN: "HCN",
  HME: "HME",
  HVT: "HVT",
  IDP: "IDP",
  IOC: "IOC",
  IS: "IS",
  ISIS: "ISIS",
  IA: "IA",
  ISF: "ISF",
  ISIL: "ISIL",
  IZ: "IZ",
  KIA: "KIA",
  MIA: "MIA",
  MOD: "MoD",
  MOI: "MoI",
  MOO: "MoO",
  MOT: "MoT",
  MSR: "MSR",
  NGO: "NGO",
  OCG: "OCG",
  OPF: "OPF",
  PMF: "PMF",
  POI: "PoI",
  POO: "PoO",
  PSC: "PSC",
  PSD: "PSD",
  PJAK: "PJAK",
  PKK: "PKK",
  SF: "SF",
  TCP: "TCP",
  VCP: "VCP",
  ARREST: "Arrest",
  PROTEST: "Protest",
  NATURAL_DISASTER: "Natural disaster",
  POLITICAL: "Political",
  GENERAL: "General news",
};

/** The abbreviations spelled out, from the report's acronym list. */
export const CLASSIFICATION_FULL: Partial<Record<EventClassification, string>> = {
  IED: "Improvised Explosive Device",
  AVIED: "Anti-Vehicle IED",
  APIED: "Anti-Personnel IED",
  UVIED: "Under Vehicle IED",
  EFP: "Explosively-Formed Projectile",
  SVBIED: "Suicide Vehicle Borne IED",
  PBIED: "Person-Borne IED",
  BBIED: "Body Borne IED",
  SVEST: "Suicide Explosive Worn Vest",
  SAF: "Small Arms Fire",
  DBS: "Drive by Shooting",
  HMG: "Heavy Machine Gun",
  HG: "Hand Grenade",
  RPG: "Rocket Propelled Grenade",
  ATGW: "Anti Tank Guided Weapon",
  IDF: "Indirect Fire",
  IRL: "Improvised Rocket Launcher",
  SAFIRE: "Surface to Air Fire",
  CPX: "Complex Attack",
  RTA: "Road Traffic Accident",
  C_PERS: "Captured Personnel",
  EOD: "Explosive Ordnance Disposal",
};

export const GOVERNORATE_LABEL: Record<GovernorateKey, string> = {
  BAGHDAD: "Baghdad",
  WASIT: "Wasit",
  SALAH_AL_DIN: "Salah al-Din",
  DIYALA: "Diyala",
  ANBAR: "Anbar",
  BABIL: "Babil",
  KARBALA: "Karbala",
  NAJAF: "Najaf",
  QADISIYAH: "Qadisiyah",
  MUTHANNA: "Muthanna",
  DHI_QAR: "Dhi Qar",
  MAYSAN: "Maysan",
  BASRA: "Basra",
  NINAWA: "Ninawa",
  KIRKUK: "Kirkuk",
  ERBIL: "Erbil",
  SULAYMANIYAH: "Sulaymaniyah",
  DUHOK: "Duhok",
  HALABJA: "Halabja",
};

/** "Hawija, Kirkuk" — most specific first; blanks and repeats dropped. */
export function locationLine(item: ReportNewsItem): string {
  // Every place the story names, "Ramadi, Anbar / Amarah, Maysan"; the
  // district (typed by hand) belongs with the first.
  const places = placesOf(item);
  if (places.length === 0) return joinPlace([item.area, item.district]);
  return places
    .map((place, i) =>
      joinPlace([
        place.area,
        i === 0 ? item.district : null,
        place.governorate ? GOVERNORATE_LABEL[place.governorate] : null,
      ]),
    )
    .filter(Boolean)
    .join(" / ");
}

/** Joins place names, skipping blanks and any name already given (an area
 * and district are often the same town). Shared with the portal. */
export function joinPlace(parts: (string | null | undefined)[]): string {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of parts) {
    const part = raw?.trim();
    if (!part || seen.has(part.toLowerCase())) continue;
    seen.add(part.toLowerCase());
    kept.push(part);
  }
  return kept.join(", ");
}
