/** Small helpers for office entries, safe to use in the browser. */

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/**
 * Turns what was typed or pasted into something the map understands. A full
 * Google Maps link gives its place name, or else its "@lat,lng"; anything
 * else is used as typed. Short share links (maps.app.goo.gl) carry neither
 * and are returned as they are, for the admin to reject.
 */
export function normalizePlace(input: string): string {
  const value = input.trim();
  if (!/^https?:\/\//i.test(value)) return value;
  try {
    const url = new URL(value);
    if (!/(^|\.)google\.[a-z.]+$/i.test(url.hostname) || !url.pathname.startsWith("/maps")) return value;
    const place = url.pathname.match(/\/maps\/place\/([^/]+)/)?.[1];
    if (place) return decodeURIComponent(place.replace(/\+/g, " "));
    const at = url.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (at) return `${at[1]},${at[2]}`;
    const q = url.searchParams.get("q") ?? url.searchParams.get("query");
    if (q) return q;
  } catch {
    // Not a link after all: used as typed.
  }
  return value;
}
