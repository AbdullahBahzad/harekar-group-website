/**
 * Which report pages run on from the one before instead of starting a new
 * sheet (client feedback, 24 Dec 2026: "a lot of empty space"). The stories,
 * map, matrix and the other text sections follow each other on the same
 * page; the cover and custom pages (freely placed elements) stay one sheet
 * each, as do the period map pages, which fill a sheet of their own.
 *
 * The report editor groups its sheets the same way, so Edit, Design and the
 * final PDF show the same pages. A "Page break" element still forces a new page.
 */

/** Keys that never flow: drawn as fixed A4 sheets. */
const FIXED = new Set(["COVER", "MAP_LANDSCAPE"]);

export type FlowGroup = { keys: string[]; flow: boolean };

/**
 * Splits the printed page keys into runs: consecutive flowing keys share one
 * run; every fixed key (`isFixed`) is a run of its own.
 */
export function flowGroups(keys: string[], isFixed: (key: string) => boolean): FlowGroup[] {
  const groups: FlowGroup[] = [];
  for (const key of keys) {
    const fixed = FIXED.has(key) || key.startsWith("page:") || isFixed(key);
    const last = groups[groups.length - 1];
    if (!fixed && last?.flow) last.keys.push(key);
    else groups.push({ keys: [key], flow: !fixed });
  }
  return groups;
}

/** The gap between two sections that share a page, in points. */
export const SECTION_GAP = 12;
