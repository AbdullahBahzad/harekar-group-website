/**
 * The look of the report PDFs: colours, font and text size (client request,
 * 11 Dec 2026: "make the style of the report changeable, not always the
 * same"). The layout stays Harekar's own; only these change.
 *
 * The default lives in Report settings (`ReportSettings.style`); a single
 * download can ask for a different look with `?look=` (see `encodeLook`).
 * The defaults are exactly the colours of Harekar's report files, so a
 * report made with no changes looks as it always has.
 *
 * Client-safe: plain data and functions.
 */

export const REPORT_FONTS = [
  { key: "Caladea", label: "Caladea (like Cambria, the original)" },
  { key: "Carlito", label: "Carlito (like Calibri)" },
  { key: "PTSerif", label: "PT Serif" },
  { key: "PTSans", label: "PT Sans" },
  { key: "Lato", label: "Lato" },
] as const;
export type ReportFontKey = (typeof REPORT_FONTS)[number]["key"];

export const STYLE_COLOR_KEYS = [
  "text",
  "link",
  "headingRow",
  "headingRowText",
  "labelCell",
  "contentCell",
  "weeklyBar",
  "weeklyBarText",
  "assessmentBar",
  "assessmentBarText",
  "assessmentHeading",
] as const;
export type StyleColorKey = (typeof STYLE_COLOR_KEYS)[number];

export type ReportStyle = {
  font: ReportFontKey;
  /** Text size in percent of the original, 85–120. */
  textSize: number;
  colors: Record<StyleColorKey, string>;
};

/** Which reports each colour appears in, for the settings panel. */
export const STYLE_COLOR_GROUPS: { group: "all" | "daily" | "weekly" | "assessment"; keys: StyleColorKey[] }[] = [
  { group: "all", keys: ["text", "link"] },
  { group: "daily", keys: ["headingRow", "headingRowText", "labelCell", "contentCell"] },
  { group: "weekly", keys: ["weeklyBar", "weeklyBarText"] },
  { group: "assessment", keys: ["assessmentBar", "assessmentBarText", "assessmentHeading"] },
];

/** Harekar's own colours (see `lib/pdf/report-look.ts` for how they are swapped). */
export const DEFAULT_REPORT_STYLE: ReportStyle = {
  font: "Caladea",
  textSize: 100,
  colors: {
    text: "#000000",
    link: "#1f5080",
    headingRow: "#e5dfec",
    headingRowText: "#000000",
    labelCell: "#f2f2f2",
    contentCell: "#eaf1dd",
    weeklyBar: "#ffc000",
    weeklyBarText: "#4a442a",
    assessmentBar: "#dbe5f1",
    assessmentBarText: "#0070c0",
    assessmentHeading: "#0070c0",
  },
};

export const TEXT_SIZE_MIN = 85;
export const TEXT_SIZE_MAX = 120;

const HEX = /^#[0-9a-f]{6}$/;
const obj = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Stored or requested style laid over `base`; anything missing or malformed keeps the base value. */
export function resolveReportStyle(stored: unknown, base: ReportStyle = DEFAULT_REPORT_STYLE): ReportStyle {
  const s = obj(stored);
  const colors = obj(s.colors);
  const font = REPORT_FONTS.some((f) => f.key === s.font) ? (s.font as ReportFontKey) : base.font;
  const size = typeof s.textSize === "number" && Number.isFinite(s.textSize) ? Math.round(s.textSize) : base.textSize;
  return {
    font,
    textSize: Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, size)),
    colors: Object.fromEntries(
      STYLE_COLOR_KEYS.map((key) => {
        const value = typeof colors[key] === "string" ? (colors[key] as string).toLowerCase() : "";
        return [key, HEX.test(value) ? value : base.colors[key]];
      }),
    ) as Record<StyleColorKey, string>,
  };
}

export function sameStyle(a: ReportStyle, b: ReportStyle): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** A look for one download, as the `look` query value (URL-safe). */
export function encodeLook(style: ReportStyle): string {
  const json = JSON.stringify(style);
  const b64 = typeof btoa === "function" ? btoa(json) : Buffer.from(json).toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The `look` query value back to a style over `base`; null when absent or unreadable. */
export function decodeLook(value: string | null | undefined, base: ReportStyle): ReportStyle | null {
  if (!value || value.length > 2000) return null;
  try {
    const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const json = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("utf8");
    return resolveReportStyle(JSON.parse(json), base);
  } catch {
    return null;
  }
}
