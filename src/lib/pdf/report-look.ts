import { Fragment, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { loadReportSettings } from "@/lib/report-settings-store";
import { DEFAULT_REPORT_STYLE, sameStyle, type ReportStyle, type StyleColorKey } from "@/lib/report-style";

/**
 * Applies a report look (colours, font, text size — `lib/report-style.ts`)
 * to a finished report document, then renders it.
 *
 * The documents themselves stay drawn in Harekar's original colours and
 * Caladea. This walks the document once before rendering and swaps each
 * original colour for the chosen one, the font for the chosen font, and
 * multiplies every text size — so the four report layouts need no change
 * and a report with the default look is byte-for-byte what it was.
 *
 * The document components are plain functions with no hooks, so they are
 * expanded here into the `@react-pdf` primitives (string types) they draw.
 */

/** `daily` = Daily Security Report, `short` = Short Summaries, `period` = Weekly/Monthly/Six-week/Yearly. */
export type ReportKind = "daily" | "short" | "period";

/** The colours each kind of report is drawn with; the others are not touched there. */
const ROLES: Record<ReportKind, StyleColorKey[]> = {
  // Daily Security Report and Short Summaries (they share the table styles).
  daily: ["text", "link", "headingRow", "headingRowText", "labelCell", "contentCell"],
  short: ["text", "link", "headingRow", "headingRowText", "labelCell", "contentCell"],
  // Weekly, Monthly, Six-week (custom dates) and Yearly.
  // With the Daily look (a design's `periodLook`) they are drawn with the Daily colours too.
  period: ["text", "link", "weeklyBar", "weeklyBarText", "assessmentBar", "assessmentBarText", "assessmentHeading", "headingRow", "headingRowText", "labelCell", "contentCell"],
};

/**
 * The exact value each colour is drawn with in the documents. Mostly the
 * default itself; where two parts share a colour but must be changeable
 * apart, one is drawn a single step off (invisible) so it can be told apart.
 */
const SOURCE: Record<StyleColorKey, string> = {
  ...DEFAULT_REPORT_STYLE.colors,
  headingRowText: "#000001",
  assessmentBarText: "#0070c1",
};

/** The families the documents name for the report font, replaced by the chosen one. */
const ORIGINAL_FONT = "Caladea";
const ARABIC_FALLBACK = "NotoNaskhArabic";

type Look = {
  colors: Map<string, string>;
  font: string;
  scale: number;
  /** Pages seen so far, and which (1-based) keep their text size. */
  pages: number;
  fixedPages: Set<number>;
};

function lookFor(style: ReportStyle, kind: ReportKind): Look {
  const colors = new Map<string, string>();
  for (const key of ROLES[kind]) {
    const from = SOURCE[key];
    const to = style.colors[key];
    if (from !== to) colors.set(from, to);
  }
  // The Daily cover places every block at a fixed spot (Harekar's Word
  // template), so bigger text would run into itself: its text keeps its size.
  return { colors, font: style.font, scale: style.textSize / 100, pages: 0, fixedPages: new Set(kind === "daily" ? [1] : []) };
}

const isColorKey = (key: string) => key === "color" || key === "fill" || key === "stroke" || /Color$/.test(key);

function mapColor(value: unknown, look: Look): unknown {
  return typeof value === "string" ? (look.colors.get(value.toLowerCase()) ?? value) : value;
}

function mapFont(value: unknown, look: Look): unknown {
  if (value === ORIGINAL_FONT) return [look.font, ARABIC_FALLBACK];
  if (Array.isArray(value) && value.includes(ORIGINAL_FONT)) {
    return value.map((family) => (family === ORIGINAL_FONT ? look.font : family));
  }
  return value;
}

function mapStyle(style: unknown, look: Look, keepSize: boolean): unknown {
  if (Array.isArray(style)) return style.map((s) => mapStyle(s, look, keepSize));
  if (!style || typeof style !== "object") return style;
  const out: Record<string, unknown> = {};
  // The Daily table's label column ("Date:", "Summary") grows with the text,
  // so bigger labels still fit; it is the only part drawn in that grey.
  const labelColumn = (style as Record<string, unknown>).backgroundColor === SOURCE.labelCell;
  for (const [key, value] of Object.entries(style)) {
    if (labelColumn && key === "width" && typeof value === "number" && look.scale > 1) {
      out[key] = Math.round(value * look.scale);
      continue;
    }
    if (isColorKey(key)) out[key] = mapColor(value, look);
    else if (key === "fontFamily") out[key] = mapFont(value, look);
    // Map labels keep their size: the maps are drawn to fit their box.
    else if (key === "fontSize" && typeof value === "number" && !keepSize) out[key] = Math.round(value * look.scale * 100) / 100;
    else out[key] = value;
  }
  return out;
}

/** Children back as separate arguments, as JSX passed them (an array argument would need keys). */
const asArgs = (children: ReactNode): ReactNode[] =>
  children === undefined ? [] : Array.isArray(children) ? children : [children];

function restyle(node: ReactNode, look: Look, keepSize = false): ReactNode {
  if (Array.isArray(node)) return node.map((child) => restyle(child, look, keepSize));
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<Record<string, unknown>>;
  const { type, props } = element;

  if (type === Fragment) {
    return createElement(Fragment, { key: element.key ?? undefined }, ...asArgs(restyle(props.children as ReactNode, look, keepSize)));
  }
  if (typeof type === "function") {
    // A document component (no hooks): expand it to what it draws.
    const rendered = (type as (p: Record<string, unknown>) => ReactNode)(props);
    return createElement(Fragment, { key: element.key ?? undefined }, restyle(rendered, look, keepSize));
  }
  if (typeof type !== "string") return node;

  if (type === "PAGE") look.pages += 1;
  const keep = keepSize || type === "SVG" || (type === "PAGE" && look.fixedPages.has(look.pages));
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(props)) {
    if (key === "children") continue;
    if (key === "style") next.style = mapStyle(value, look, keep);
    else if (key === "fill" || key === "stroke" || key === "color" || key === "stopColor") next[key] = mapColor(value, look);
    else if (key === "render" && typeof value === "function") {
      // Running page headers/footers are drawn per page by a function.
      const render = value as (arg: unknown) => ReactNode;
      next.render = (arg: unknown) => restyle(render(arg), look, keep);
    } else next[key] = value;
  }
  const children = props.children === undefined ? undefined : restyle(props.children as ReactNode, look, keep);
  return createElement(type, { ...next, key: element.key ?? undefined }, ...asArgs(children));
}

/**
 * Renders a report document in a look: the one asked for, otherwise the
 * default from Report settings. Every report PDF goes through here.
 */
export async function renderReportWithLook(
  document: ReactElement,
  kind: ReportKind,
  look?: ReportStyle | null,
): Promise<Buffer> {
  const style = look ?? (await loadReportSettings()).style;
  const styled = sameStyle(style, DEFAULT_REPORT_STYLE) ? document : (restyle(document, lookFor(style, kind)) as ReactElement);
  // @react-pdf's types want a <Document> element; `styled` is one.
  return Buffer.from(await renderToBuffer(styled as Parameters<typeof renderToBuffer>[0]));
}
