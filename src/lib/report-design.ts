import { DEFAULT_REPORT_STYLE, resolveReportStyle, type ReportStyle } from "@/lib/report-style";
import type { PeriodKind } from "@/lib/report-periods";
import {
  GOVERNORATES,
  REPORT_REGIONS,
  THREAT_LEVELS,
  type GovernorateKey,
  type ReportRegion,
  type ThreatLevel,
} from "@/lib/report-shape";
import { sanitizeRich } from "@/lib/rich-text";

/**
 * The report editor's model (client brief, 22 Dec 2026): design presets,
 * the per-report layout, and the elements an analyst can insert.
 *
 * - A *preset* is a saved look for one report kind: base layout ("Harekar
 *   Classic" = the Word templates, "Design A — Command"), colours, font,
 *   threat colours, cover title, cover photo, Harekar logo, emergency strip,
 *   contact block, which pages print and in what order, and elements added
 *   in Design mode. Saved reports point at a preset *version*, so an old
 *   report re-downloads unchanged.
 * - A report's own *layout* is what the analyst changed for this report
 *   only: its cover title and photo, the client logo, elements added in Edit
 *   mode, hidden risk-matrix rows, and which section each story sits in.
 *
 * Positions are in PDF points (A4 = 595 × 842), so the editor's pages and the
 * PDF share one coordinate system. Client-safe: plain data and functions.
 */

export const REPORT_KINDS = ["DAILY", "WEEKLY", "MONTHLY", "SIXMONTH", "YEARLY", "CUSTOM"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const isReportKind = (value: unknown): value is ReportKind =>
  typeof value === "string" && (REPORT_KINDS as readonly string[]).includes(value);
export const isPeriodKind = (kind: ReportKind): kind is PeriodKind => kind !== "DAILY";

export const DESIGN_BASES = ["classic", "command"] as const;
export type DesignBase = (typeof DESIGN_BASES)[number];

export const PAGE_W = 595.28;
export const PAGE_H = 841.89;

/* ---- pages ------------------------------------------------------------------ */

/** The built-in pages each base offers, in their default order; the cover is always first and not listed. */
export function builtInPages(kind: ReportKind, base: DesignBase): string[] {
  if (base === "command") {
    return kind === "DAILY"
      ? ["ACRONYMS", "KURDISTAN", "IRAQ", "MAP", "MATRIX"]
      : ["SUMMARY", "ACRONYMS", "KURDISTAN", "IRAQ", "MAP", "MATRIX"];
  }
  if (kind === "DAILY") return ["ACRONYMS", "STORIES", "MAP", "MATRIX"];
  return kind === "WEEKLY" || kind === "MONTHLY"
    ? ["SUMMARY", "MAP", "KURDISTAN", "NORTH", "WIDE", "AOR", "THREAT", "EMERGENCY", "ACRONYMS"]
    : ["SUMMARY", "MAP", "KURDISTAN", "NORTH", "WIDE", "THREAT", "EMERGENCY", "ACRONYMS"];
}

/** Pages whose content is placed by position (absolute elements); every other page flows. */
export const PERIOD_LOOKS = ["daily", "original"] as const;
export type PeriodLook = (typeof PERIOD_LOOKS)[number];

export const LOGO_COLORS = ["original", "white", "black"] as const;
export type LogoColor = (typeof LOGO_COLORS)[number];
/** The editor's look for a logo colour (the PDF recolours the picture itself — `pdf/logo-color.ts`). */
export const LOGO_FILTER: Record<LogoColor, string | undefined> = {
  original: undefined,
  white: "brightness(0) invert(1)",
  black: "brightness(0)",
};

export const isFixedPage = (key: string) => key === "COVER" || key.startsWith("page:");

/** English titles of the built-in pages, as printed; a preset may rename them. */
export const DEFAULT_PAGE_TITLES: Record<string, string> = {
  ACRONYMS: "ACRONYMS",
  STORIES: "SIGNIFICANT EVENTS",
  KURDISTAN: "KURDISTAN REGION",
  IRAQ: "IRAQ WIDE",
  NORTH: "SIGNIFICANT EVENTS – IRAQ NORTH",
  WIDE: "SIGNIFICANT EVENTS – IRAQ WIDE",
  MAP: "EVENT MAP",
  MATRIX: "GOVERNORATE RISK MATRIX",
  SUMMARY: "GENERAL SUMMARY",
  AOR: "SIGNIFICANT EVENTS – AREA OF OPERATIONS",
  THREAT: "THREATS LEVEL",
  EMERGENCY: "POCs / EMERGENCY NUMBERS",
};

export type PageSetting = { key: string; show: boolean };
export type CustomPage = { id: string; title: string };

/* ---- elements --------------------------------------------------------------- */

export const ELEMENT_TYPES = ["text", "image", "table", "divider", "callout", "map", "pagebreak"] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];
/** What an analyst may insert in Edit mode (this report only); the rest is Design mode. */
export const EDIT_MODE_ELEMENTS: ElementType[] = ["text", "image", "callout"];

export const CALLOUT_TONES = ["gold", "blue", "red", "grey"] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];
export const DIVIDER_COLORS = ["gold", "black"] as const;
export type DividerColor = (typeof DIVIDER_COLORS)[number];

export type ImageCrop = { x: number; y: number; w: number; h: number };

export type ReportElement = {
  id: string;
  type: ElementType;
  /** The page it sits on: "COVER", a built-in page key, or "page:<id>". */
  page: string;
  /* On a fixed page (cover, added pages): position and size in points. */
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  locked: boolean;
  /* On a flowing page: where in the flow, and how wide (percent of the text width). */
  anchor: string;
  width: number;
  align: "left" | "center" | "right";
  /* Content. */
  html: string;
  imageId: string | null;
  fit: "contain" | "cover";
  crop: ImageCrop | null;
  caption: string;
  alt: string;
  rows: string[][];
  header: boolean;
  color: DividerColor;
  tone: CalloutTone;
  mapKind: "event" | "governorate";
  governorate: GovernorateKey | null;
};

/** "start", "end", or "story:<n>" (after story n, 1-based). */
export const ANCHOR_PATTERN = /^(start|end|story:\d{1,4})$/;

let counter = 0;
export function newId(prefix = "el"): string {
  counter += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${random}`;
}

/** A fresh element of a type, placed sensibly on the page. */
export function newElement(type: ElementType, page: string, at?: { x: number; y: number }): ReportElement {
  const size: Record<ElementType, [number, number]> = {
    text: [220, 60],
    image: [220, 150],
    table: [400, 90],
    divider: [480, 6],
    callout: [300, 70],
    map: [300, 260],
    pagebreak: [480, 10],
  };
  const [w, h] = size[type];
  const x = Math.max(24, Math.min(PAGE_W - w - 24, (at?.x ?? (PAGE_W - w) / 2)));
  const y = Math.max(24, Math.min(PAGE_H - h - 24, at?.y ?? 400));
  return {
    id: newId(),
    type,
    page,
    x: Math.round(x),
    y: Math.round(y),
    w,
    h,
    z: 1,
    locked: false,
    anchor: "end",
    width: type === "divider" || type === "table" || type === "pagebreak" ? 100 : type === "map" ? 80 : 60,
    align: "center",
    html: type === "text" ? "Text" : type === "callout" ? "<b>Note:</b> " : "",
    imageId: null,
    fit: "contain",
    crop: null,
    caption: "",
    alt: "",
    rows:
      type === "table"
        ? [
            ["Heading", "Heading", "Heading"],
            ["", "", ""],
            ["", "", ""],
          ]
        : [],
    header: true,
    color: "gold",
    tone: "gold",
    mapKind: "event",
    governorate: null,
  };
}

const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const str = (value: unknown, max: number, fallback = "") => (typeof value === "string" ? value.slice(0, max) : fallback);
const oneOf = <T extends string>(value: unknown, list: readonly T[], fallback: T): T =>
  typeof value === "string" && (list as readonly string[]).includes(value) ? (value as T) : fallback;
const GOVERNORATE_KEYS = new Set<string>(GOVERNORATES.map((g) => g.key));
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const PAGE_KEY = /^([A-Z]{2,12}|page:[A-Za-z0-9_-]{1,64})$/;

/** One element as stored, checked field by field; anything unusable is dropped. */
export function resolveElement(raw: unknown): ReportElement | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const e = raw as Record<string, unknown>;
  const type = oneOf(e.type, ELEMENT_TYPES, "text");
  if (e.type !== type) return null;
  const page = typeof e.page === "string" && PAGE_KEY.test(e.page) ? e.page : null;
  if (!page) return null;
  const base = newElement(type, page);
  const w = num(e.w, base.w, 10, PAGE_W);
  const h = num(e.h, base.h, 4, PAGE_H);
  const rows = Array.isArray(e.rows)
    ? e.rows.slice(0, 40).map((row) => (Array.isArray(row) ? row.slice(0, 8).map((cell) => sanitizeRich(str(cell, 2000))) : []))
    : base.rows;
  const crop = e.crop && typeof e.crop === "object" ? (e.crop as Record<string, unknown>) : null;
  return {
    ...base,
    id: typeof e.id === "string" && ID.test(e.id) ? e.id : base.id,
    // Nothing may cross the page edge (brief: "layout safety").
    x: num(e.x, base.x, 0, PAGE_W - w),
    y: num(e.y, base.y, 0, PAGE_H - h),
    w,
    h,
    z: Math.round(num(e.z, 1, 0, 999)),
    locked: e.locked === true,
    anchor: typeof e.anchor === "string" && ANCHOR_PATTERN.test(e.anchor) ? e.anchor : "end",
    width: Math.round(num(e.width, base.width, 10, 100)),
    align: oneOf(e.align, ["left", "center", "right"] as const, "center"),
    html: sanitizeRich(str(e.html, 20000)),
    imageId: typeof e.imageId === "string" && ID.test(e.imageId) ? e.imageId : null,
    fit: oneOf(e.fit, ["contain", "cover"] as const, "contain"),
    crop: crop
      ? {
          x: num(crop.x, 0, 0, 0.95),
          y: num(crop.y, 0, 0, 0.95),
          w: num(crop.w, 1, 0.05, 1),
          h: num(crop.h, 1, 0.05, 1),
        }
      : null,
    caption: str(e.caption, 300),
    alt: str(e.alt, 300),
    rows,
    header: e.header !== false,
    color: oneOf(e.color, DIVIDER_COLORS, "gold"),
    tone: oneOf(e.tone, CALLOUT_TONES, "gold"),
    mapKind: oneOf(e.mapKind, ["event", "governorate"] as const, "event"),
    governorate: typeof e.governorate === "string" && GOVERNORATE_KEYS.has(e.governorate) ? (e.governorate as GovernorateKey) : null,
  };
}

export function resolveElements(raw: unknown, allowed?: readonly ElementType[]): ReportElement[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 200)
    .map(resolveElement)
    .filter((e): e is ReportElement => Boolean(e) && (!allowed || allowed.includes(e!.type)));
}

/* ---- presets ------------------------------------------------------------------ */

/** A box on the cover, in points from the page's top left. */
export type LogoBox = { x: number; y: number; w: number; h: number };

export type CoverBoxes = { harekar: LogoBox; client: LogoBox | null; photo: LogoBox };

/** Where the cover's logos and photo sit when the design has not moved them, as the printed covers always had them. */
export function defaultCoverBoxes(kind: ReportKind, base: DesignBase): CoverBoxes {
  if (base === "command") {
    return {
      harekar: { x: 36, y: 34, w: 160, h: 76 },
      client: { x: Math.round(PAGE_W - 36 - 120), y: 34, w: 120, h: 76 },
      photo: { x: 318, y: 178, w: 241, h: 222 },
    };
  }
  if (kind === "DAILY") {
    return { harekar: { x: 188, y: 6, w: 200, h: 78 }, client: { x: 430, y: 10, w: 140, h: 70 }, photo: { x: 315, y: 95, w: 252, h: 239 } };
  }
  // Classic period covers: the logo card top right; the client logo sits in the contact block unless moved.
  const assessment = kind === "CUSTOM";
  return {
    harekar: { x: assessment ? 352 : 318, y: 44, w: 214, h: 90 },
    client: null,
    photo: { x: 270, y: assessment ? 172 : 160, w: Math.round(PAGE_W - 18 - 270), h: assessment ? 210 : 222 },
  };
}

/** The cover's boxes for a design: where it put them, else the defaults. */
export function coverBoxesOf(design: Pick<PresetDesign, "base" | "logoBox" | "clientLogoBox" | "photoBox">, kind: ReportKind): CoverBoxes {
  const d = defaultCoverBoxes(kind, design.base);
  return { harekar: design.logoBox ?? d.harekar, client: design.clientLogoBox ?? d.client, photo: design.photoBox ?? d.photo };
}

function logoBox(raw: unknown): LogoBox | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
  const w = Math.min(PAGE_W, Math.max(24, n(b.w)));
  const h = Math.min(PAGE_H, Math.max(16, n(b.h)));
  const x = Math.min(PAGE_W - w, Math.max(0, n(b.x)));
  const y = Math.min(PAGE_H - h, Math.max(0, n(b.y)));
  return [x, y, w, h].every(Number.isFinite) ? { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) } : null;
}

export type PresetDesign = {
  base: DesignBase;
  style: ReportStyle;
  threatColors: Record<ThreatLevel, string>;
  /** Design A's bars and its gold accent. */
  dark: string;
  accent: string;
  /** Cover title lines ("\n" between lines). The date line is added below it. */
  coverTitle: string;
  emergency: { line: string; email: string };
  /** Lines; a line with an @ prints as an email link. */
  contactBlock: string;
  coverPhotoId: string | null;
  harekarLogoId: string | null;
  /** The Harekar logo in its own colours, or all white / all black (client brief, 24 Dec 2026). */
  logoColor: LogoColor;
  /** The white card (and shadow) behind the Harekar logo; off for a white logo on a dark band. */
  logoCard: boolean;
  /**
   * Weekly, Monthly, Six-month, Yearly and Custom reports: "daily" = drawn with the
   * Daily report's shapes, colours and text (bordered table, lavender heading rows,
   * green cells); "original" = the gold / blue bars of Harekar's period files.
   * The sections and their content are the same either way (client note, 25 Dec 2026).
   */
  periodLook: PeriodLook;
  /** Where the Harekar logo sits on the cover; null = its usual place. */
  logoBox: LogoBox | null;
  /** Where the client's logo sits on the cover; null = its usual place. */
  clientLogoBox: LogoBox | null;
  /** Where the cover photo sits; null = its usual place. */
  photoBox: LogoBox | null;
  /** No cover photo at all. */
  coverPhotoOff: boolean;
  pages: PageSetting[];
  pageTitles: Record<string, string>;
  customPages: CustomPage[];
  acronymsPrint: "all" | "used";
  elements: ReportElement[];
};

export const DEFAULT_THREAT_COLORS: Record<ThreatLevel, string> = {
  LOW: "#2e7d32",
  MODERATE: "#e0b100",
  HIGH: "#d9480f",
  CRITICAL: "#8b0000",
};

const HEX = /^#[0-9a-f]{6}$/i;
const color = (value: unknown, fallback: string) => (typeof value === "string" && HEX.test(value) ? value.toLowerCase() : fallback);

export function defaultCoverTitle(kind: ReportKind): string {
  switch (kind) {
    case "DAILY":
      return "Daily Security Report Update - Kurdistan\nHarekar For Private Guarding";
    case "WEEKLY":
      return "Weekly Security Report";
    case "MONTHLY":
      return "Monthly Security Report";
    case "SIXMONTH":
      return "Six-Month Security Report";
    case "YEARLY":
      return "Yearly Security Report";
    case "CUSTOM":
      return "Security Report Risk Assessment";
  }
}

export const DEFAULT_CONTACT_BLOCK = [
  "Harekar For Private Guarding",
  "Contact Information",
  "Dream City 100m road",
  "Erbil, Kurdistan Region of Iraq",
  "Phone Iraq +964 750 445 7862 - +964 750 4580092",
  "operationsmanager@harekargroup.com",
].join("\n");

export function defaultDesign(kind: ReportKind, base: DesignBase): PresetDesign {
  return {
    base,
    style: DEFAULT_REPORT_STYLE,
    threatColors: DEFAULT_THREAT_COLORS,
    dark: "#1c2430",
    accent: "#c9a227",
    coverTitle: defaultCoverTitle(kind),
    emergency: { line: "07504457862 – 07504580092", email: "operations@harekargroup.com" },
    contactBlock: DEFAULT_CONTACT_BLOCK,
    coverPhotoId: null,
    harekarLogoId: null,
    logoColor: "original",
    logoCard: true,
    periodLook: "daily",
    logoBox: null,
    clientLogoBox: null,
    photoBox: null,
    coverPhotoOff: false,
    pages: builtInPages(kind, base).map((key) => ({ key, show: true })),
    pageTitles: Object.fromEntries(builtInPages(kind, base).map((key) => [key, DEFAULT_PAGE_TITLES[key] ?? key])),
    customPages: [],
    acronymsPrint: "all",
    elements: [],
  };
}

/** A stored design, laid over the defaults of its kind and base; unknown pages and bad values are dropped. */
export function resolveDesign(raw: unknown, kind: ReportKind): PresetDesign {
  const s = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const base = oneOf(s.base, DESIGN_BASES, "classic");
  const d = defaultDesign(kind, base);
  const tc = s.threatColors && typeof s.threatColors === "object" ? (s.threatColors as Record<string, unknown>) : {};
  const em = s.emergency && typeof s.emergency === "object" ? (s.emergency as Record<string, unknown>) : {};
  const customPages: CustomPage[] = Array.isArray(s.customPages)
    ? s.customPages
        .slice(0, 20)
        .flatMap((p) => {
          const page = p && typeof p === "object" ? (p as Record<string, unknown>) : {};
          return typeof page.id === "string" && ID.test(page.id) ? [{ id: page.id, title: str(page.title, 120) }] : [];
        })
    : [];
  const builtIn = builtInPages(kind, base);
  const allowed = new Set([...builtIn, ...customPages.map((p) => `page:${p.id}`)]);
  const seen = new Set<string>();
  const pages: PageSetting[] = [];
  if (Array.isArray(s.pages)) {
    for (const entry of s.pages) {
      const p = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {};
      if (typeof p.key !== "string" || !allowed.has(p.key) || seen.has(p.key)) continue;
      seen.add(p.key);
      pages.push({ key: p.key, show: p.show !== false });
    }
  }
  for (const key of allowed) if (!seen.has(key)) pages.push({ key, show: true });
  const titles = s.pageTitles && typeof s.pageTitles === "object" ? (s.pageTitles as Record<string, unknown>) : {};
  return {
    base,
    style: resolveReportStyle(s.style),
    threatColors: Object.fromEntries(THREAT_LEVELS.map((level) => [level, color(tc[level], d.threatColors[level])])) as Record<ThreatLevel, string>,
    dark: color(s.dark, d.dark),
    accent: color(s.accent, d.accent),
    coverTitle: str(s.coverTitle, 300, d.coverTitle),
    emergency: { line: str(em.line, 200, d.emergency.line), email: str(em.email, 200, d.emergency.email) },
    contactBlock: str(s.contactBlock, 1000, d.contactBlock),
    coverPhotoId: typeof s.coverPhotoId === "string" && ID.test(s.coverPhotoId) ? s.coverPhotoId : null,
    harekarLogoId: typeof s.harekarLogoId === "string" && ID.test(s.harekarLogoId) ? s.harekarLogoId : null,
    logoColor: LOGO_COLORS.includes(s.logoColor as LogoColor) ? (s.logoColor as LogoColor) : "original",
    logoCard: s.logoCard !== false,
    periodLook: s.periodLook === "original" ? "original" : "daily",
    logoBox: logoBox(s.logoBox),
    clientLogoBox: logoBox(s.clientLogoBox),
    photoBox: logoBox(s.photoBox),
    coverPhotoOff: s.coverPhotoOff === true,
    pages,
    pageTitles: Object.fromEntries(builtIn.map((key) => [key, str(titles[key], 120, d.pageTitles[key] ?? key)])),
    customPages,
    acronymsPrint: s.acronymsPrint === "used" ? "used" : "all",
    elements: resolveElements(s.elements),
  };
}

/** The pages to print after the cover, in order: built-in keys and "page:<id>". */
export function printedPages(design: PresetDesign): string[] {
  return design.pages.filter((p) => p.show).map((p) => p.key);
}

/* ---- the per-report layout ------------------------------------------------- */

export type ClientLogoChoice = { clientId: string } | { imageId: string } | null;

export type ReportLayout = {
  presetId: string | null;
  presetVersion: number | null;
  /** Cover title for this report; null = the preset's. */
  title: string | null;
  /** Cover photo for this report (`ReportImage` id); null = the preset's. */
  coverPhotoId: string | null;
  /** Client logo on the cover: off by default. */
  clientLogo: ClientLogoChoice;
  /** Elements added in Edit mode: this report only. */
  elements: ReportElement[];
  /** Risk-matrix rows left out of this report (rows can be hidden, not deleted). */
  hiddenGovernorates: GovernorateKey[];
  /** Per story (same order as the stories): the section it was dragged into, or null = by its place. */
  sections: (ReportRegion | null)[];
  /** "Only the acronyms used" for this report; null = the preset's choice. */
  acronymsPrint: "all" | "used" | null;
};

export const EMPTY_LAYOUT: ReportLayout = {
  presetId: null,
  presetVersion: null,
  title: null,
  coverPhotoId: null,
  clientLogo: null,
  elements: [],
  hiddenGovernorates: [],
  sections: [],
  acronymsPrint: null,
};

export function resolveLayout(raw: unknown): ReportLayout {
  const s = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const logo = s.clientLogo && typeof s.clientLogo === "object" ? (s.clientLogo as Record<string, unknown>) : null;
  return {
    presetId: typeof s.presetId === "string" && ID.test(s.presetId) ? s.presetId : null,
    presetVersion: typeof s.presetVersion === "number" && Number.isInteger(s.presetVersion) ? s.presetVersion : null,
    title: typeof s.title === "string" ? s.title.slice(0, 300) : null,
    coverPhotoId: typeof s.coverPhotoId === "string" && ID.test(s.coverPhotoId) ? s.coverPhotoId : null,
    clientLogo:
      logo && typeof logo.clientId === "string" && ID.test(logo.clientId)
        ? { clientId: logo.clientId }
        : logo && typeof logo.imageId === "string" && ID.test(logo.imageId)
          ? { imageId: logo.imageId }
          : null,
    elements: resolveElements(s.elements, EDIT_MODE_ELEMENTS),
    hiddenGovernorates: Array.isArray(s.hiddenGovernorates)
      ? s.hiddenGovernorates.filter((g): g is GovernorateKey => typeof g === "string" && GOVERNORATE_KEYS.has(g))
      : [],
    sections: Array.isArray(s.sections)
      ? s.sections.slice(0, 500).map((r) => (typeof r === "string" && (REPORT_REGIONS as readonly string[]).includes(r) ? (r as ReportRegion) : null))
      : [],
    acronymsPrint: s.acronymsPrint === "used" || s.acronymsPrint === "all" ? s.acronymsPrint : null,
  };
}

/** Every image a design and layout use, for loading them in one query. */
export function imageIdsOf(design: PresetDesign, layout: ReportLayout): string[] {
  const ids = new Set<string>();
  for (const e of [...design.elements, ...layout.elements]) if (e.imageId) ids.add(e.imageId);
  if (design.coverPhotoId) ids.add(design.coverPhotoId);
  if (layout.coverPhotoId) ids.add(layout.coverPhotoId);
  if (layout.clientLogo && "imageId" in layout.clientLogo) ids.add(layout.clientLogo.imageId);
  return [...ids];
}

/** The 5 groups of the risk matrix as the brief names them (Basra sits with the South). */
export const MATRIX_GROUPS: { key: string; label: string; governorates: GovernorateKey[] }[] = [
  { key: "KRI", label: "Kurdistan Region of Iraq", governorates: ["ERBIL", "SULAYMANIYAH", "DUHOK", "HALABJA"] },
  { key: "NORTHERN", label: "Northern Iraq", governorates: ["NINAWA", "KIRKUK"] },
  { key: "BAGHDAD", label: "Baghdad", governorates: ["BAGHDAD"] },
  { key: "CENTRAL", label: "Central Iraq", governorates: ["WASIT", "SALAH_AL_DIN", "DIYALA", "ANBAR", "BABIL", "KARBALA"] },
  { key: "SOUTHERN", label: "Southern Iraq", governorates: ["NAJAF", "QADISIYAH", "MUTHANNA", "DHI_QAR", "MAYSAN", "BASRA"] },
];
