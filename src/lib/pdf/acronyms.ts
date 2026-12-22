/**
 * The acronym glossary printed in the reports.
 *
 * Since the client brief of 22 Dec 2026 the list is edited on the website
 * (`ReportAcronym`, see `lib/acronyms-db.ts`); the migration that made that
 * table started it from this list, which stays as the fallback when the
 * database cannot be read. Client-safe.
 */

export type Acronym = { term: string; definition: string };

export const ACRONYM_COLUMNS: readonly Acronym[][] = [
  [
    { term: "AQIZAM", definition: "Al Qaida Associated Movements" },
    { term: "AO", definition: "Area of Operations" },
    { term: "APC", definition: "Armored Personnel Carrier" },
    { term: "APIED", definition: "Anti-Personnel IED" },
    { term: "AQ", definition: "Al-Qaeda" },
    { term: "AT", definition: "Anti-Tank" },
    { term: "ATGW", definition: "Anti Tank Guided Weapon" },
    { term: "AVIED", definition: "Anti-Vehicle IED" },
    { term: "BXP", definition: "Border Crossing Point" },
    { term: "BBIED", definition: "Body Borne IED" },
    { term: "CP", definition: "Check Point" },
    { term: "CLC", definition: "Concerned Local Citizens" },
    { term: "CPX", definition: "Complex Attack" },
    { term: "C-PERS", definition: "Captured Personnel" },
    { term: "CoP", definition: "Chief of Police" },
    { term: "CET", definition: "Convoy Escort Team" },
    { term: "DBS", definition: "Drive by Shooting" },
    { term: "DoD", definition: "Department of Defense" },
    { term: "DoS", definition: "Department of State" },
    { term: "ECP", definition: "Entry Control Point" },
    { term: "EOD", definition: "Explosive Ordinance Disposal" },
    { term: "EFP", definition: "Explosively-Formed Projectile" },
    { term: "FoM", definition: "Freedom of Movement" },
    { term: "GoI", definition: "Government of Iraq" },
  ],
  [
    { term: "HCN", definition: "Host Country National" },
    { term: "HG", definition: "Hand Grenade" },
    { term: "HME", definition: "Home Made Explosive" },
    { term: "HMG", definition: "Heavy Machine Gun" },
    { term: "HVT", definition: "High Value Target" },
    { term: "IDF", definition: "Indirect Fire" },
    { term: "IDP", definition: "Internally Displaced Persons" },
    { term: "IED", definition: "Improvised Explosive Device" },
    { term: "IOC", definition: "International Oil Company" },
    { term: "IRL", definition: "Improvised Rocket Launcher" },
    { term: "IS", definition: "Islamic State" },
    { term: "IZ", definition: "International Zone" },
    { term: "ISIS", definition: "Islamic State of Iraq and Syria" },
    { term: "IA", definition: "Iraqi Army" },
    { term: "ISF", definition: "Iraqi Security Forces" },
    { term: "ISIL", definition: "Islamic State Iraq and Levant" },
    { term: "KIA", definition: "Killed in Action" },
    { term: "MIA", definition: "Missing in Action" },
    { term: "MoD", definition: "Ministry of Defense" },
    { term: "MoI", definition: "Ministry of Interior" },
    { term: "MoO", definition: "Ministry of Oil" },
    { term: "MoT", definition: "Ministry of Transportation" },
    { term: "MSR", definition: "Main Supply Route" },
    { term: "NGO", definition: "Non-Governmental Organization" },
  ],
  [
    { term: "OCG", definition: "Organized Crime Group" },
    { term: "OPF", definition: "Oil Protection Force" },
    { term: "PBIED", definition: "Person-Borne Improvised Explosive Device" },
    { term: "PMF", definition: "Popular Mobilization Forces" },
    { term: "PoI", definition: "Point of Impact" },
    { term: "PoO", definition: "Point of Origin" },
    { term: "PSC", definition: "Private Security Company" },
    { term: "PSD", definition: "Private Security Detail" },
    { term: "PJAK", definition: "Party of Free Life in Kurdistan" },
    { term: "PKK", definition: "Kurdistan Workers Party" },
    { term: "RPG", definition: "Rocket Propelled Grenade" },
    { term: "RTA", definition: "Road Traffic Accident" },
    { term: "SAF", definition: "Small Arms Fire" },
    { term: "SAFIRE", definition: "Surface to Air Fire" },
    { term: "SF", definition: "Special Forces" },
    { term: "SVBIED", definition: "Suicide Vehicle Borne IED" },
    { term: "SVEST", definition: "Suicide Explosive Worn Vest" },
    { term: "TCP", definition: "Traffic Control Point" },
    { term: "UVIED", definition: "Under Vehicle IED" },
    { term: "VCP", definition: "Vehicle Checkpoint" },
  ],
];

/** The built-in list, one entry per acronym. */
export const DEFAULT_ACRONYMS: readonly Acronym[] = ACRONYM_COLUMNS.flat();

/** A–Z by acronym, ignoring case. */
export function sortAcronyms<T extends Acronym>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => a.term.localeCompare(b.term, "en", { sensitivity: "base" }));
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Only the acronyms that appear in the given text: as a whole word, written
 * the same way, a plural "s" allowed ("IED", "IEDs" — not "SIEDE").
 */
export function acronymsUsedIn(list: readonly Acronym[], texts: readonly string[]): Acronym[] {
  const text = texts.join("\n");
  return list.filter((entry) =>
    new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(entry.term)}s?(?=$|[^\\p{L}\\p{N}])`, "u").test(text),
  );
}

/** Splits a list into `count` columns, top to bottom then left to right. */
export function acronymColumns(list: readonly Acronym[], count = 3): Acronym[][] {
  const perColumn = Math.max(1, Math.ceil(list.length / count));
  const columns: Acronym[][] = [];
  for (let i = 0; i < count; i += 1) columns.push(list.slice(i * perColumn, (i + 1) * perColumn));
  return columns.filter((column) => column.length > 0);
}
