import { readFile } from "node:fs/promises";
import path from "node:path";
import { Font } from "@react-pdf/renderer";
import { renderReportWithLook } from "./report-look";
import type { ReportStyle } from "@/lib/report-style";
import { ReportDocument, type ReportPdfItem } from "./report-document";
import { acronymsForReport } from "@/lib/acronyms-db";
import { loadCoverPhoto, loadReportSettings } from "@/lib/report-settings-store";
import { harekarLogoFor } from "@/lib/report-logos";
import type { GovernorateRiskEntry, ThreatLevel } from "@/lib/report-shape";

/*
 * `@react-pdf/renderer`'s default hyphenation engine dynamically loads a
 * locale dictionary in a way that only resolves inside a bundler (Next's
 * Turbopack/webpack rewrite the require; a plain Node `import` does not,
 * and throws `ERR_PACKAGE_PATH_NOT_EXPORTED`). This bulletin's text does not
 * need mid-word hyphenation, so the callback is replaced with a no-op —
 * "the word as given" — rather than pulling in the dictionary at all.
 */
Font.registerHyphenationCallback((word) => [word]);

/*
 * Caladea: an open-licence (OFL) font drawn to Cambria's metrics, standing in
 * for the Cambria of Harekar's Word template, which is not licensed for
 * embedding. Same widths, so lines break where the template's do.
 */
const FONT_DIR = path.join(process.cwd(), "public", "pdf", "fonts");
Font.register({
  family: "Caladea",
  fonts: [
    { src: path.join(FONT_DIR, "Caladea-Regular.ttf") },
    { src: path.join(FONT_DIR, "Caladea-Bold.ttf"), fontWeight: "bold" },
    { src: path.join(FONT_DIR, "Caladea-Italic.ttf"), fontStyle: "italic" },
    { src: path.join(FONT_DIR, "Caladea-BoldItalic.ttf"), fontWeight: "bold", fontStyle: "italic" },
  ],
});

/*
 * Noto Naskh Arabic (OFL), the fallback for Arabic and Kurdish (Sorani)
 * letters, which Caladea does not have: two of the news sources (964 Media,
 * Kurdiu) write in Arabic and Kurdish, and their stories printed as boxes.
 * Every report font is `REPORT_FONTS` — Caladea first, this second.
 */
Font.register({
  family: "NotoNaskhArabic",
  fonts: [
    { src: path.join(FONT_DIR, "NotoNaskhArabic-Regular.ttf") },
    { src: path.join(FONT_DIR, "NotoNaskhArabic-Bold.ttf"), fontWeight: "bold" },
    { src: path.join(FONT_DIR, "NotoNaskhArabic-Regular.ttf"), fontStyle: "italic" },
    { src: path.join(FONT_DIR, "NotoNaskhArabic-Bold.ttf"), fontWeight: "bold", fontStyle: "italic" },
  ],
});

/*
 * The other report fonts Report settings can choose (all OFL, licences beside
 * them): Carlito is drawn to Calibri's metrics; PT Serif, PT Sans and Lato are
 * plain modern faces. Noto Naskh Arabic stays the fallback for every one.
 */
for (const [family, file] of [
  ["Carlito", "Carlito"],
  ["PTSerif", "PT_Serif-Web"],
  ["PTSans", "PT_Sans-Web"],
  ["Lato", "Lato"],
] as const) {
  Font.register({
    family,
    fonts: [
      { src: path.join(FONT_DIR, `${file}-Regular.ttf`) },
      { src: path.join(FONT_DIR, `${file}-Bold.ttf`), fontWeight: "bold" },
      { src: path.join(FONT_DIR, `${file}-Italic.ttf`), fontStyle: "italic" },
      { src: path.join(FONT_DIR, `${file}-BoldItalic.ttf`), fontWeight: "bold", fontStyle: "italic" },
    ],
  });
}

/**
 * The cover assets, read once per render rather than embedded in the
 * component tree — `@react-pdf/renderer`'s `<Image>` wants raw bytes, and
 * reading a public asset from disk is the one thing a document component
 * (shared with nothing server-only in mind) should not do itself.
 */
/** The Erbil Citadel photograph from the template's cover. */
const COVER_PHOTO_PATH = path.join(process.cwd(), "public", "pdf", "erbil-citadel.jpg");

export type RenderReportPdfInput = {
  date: Date;
  kurdistanThreat: ThreatLevel;
  iraqThreat: ThreatLevel;
  politicalKurdistan: string | null;
  politicalIraq: string | null;
  weather: string | null;
  executiveSummary: string | null;
  items: ReportPdfItem[];
  governorates: GovernorateRiskEntry[];
  /** Print each event's source link (the "with sources" version). */
  withSources: boolean;
  /** A client's logo for the cover (PNG or JPEG bytes), when one was picked. */
  clientLogo?: Buffer | null;
  /** A look for this one download; otherwise the default from Report settings. */
  look?: ReportStyle | null;
  /** Harekar's logo for this one download (`hlogo`); otherwise the default. */
  harekarLogo?: string | null;
};

/** `17 August 2026`, matching the template's own date format. */
function formatCoverDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Harekar's logo and the cover photo, for any report document. The logo is
 * the one this download asked for (`hlogo`), else Report settings' default,
 * else the original (`lib/report-logos.ts`).
 */
export async function readReportAssets(
  harekarLogo?: string | null,
): Promise<{ logo: Buffer; coverPhoto: Buffer; emergency: string; emergencyEmail: string }> {
  // The photo uploaded in Report settings, otherwise the template's own.
  const [settings, uploaded] = await Promise.all([loadReportSettings(), loadCoverPhoto()]);
  const logo = await harekarLogoFor(harekarLogo, settings.harekarLogoId);
  return {
    logo,
    coverPhoto: uploaded?.data ?? (await readFile(COVER_PHOTO_PATH)),
    // The Daily cover's emergency strip: Report settings' number line and
    // its first email (brief, 22 Dec 2026: "numbers and email editable").
    emergency: settings.contacts.emergency,
    emergencyEmail: settings.contacts.emails.split("\n").map((line) => line.trim()).find(Boolean) ?? "",
  };
}

export { formatCoverDate };

export async function renderReportPdf(
  report: RenderReportPdfInput,
): Promise<Buffer> {
  const [{ logo, coverPhoto, emergency, emergencyEmail }, acronyms] = await Promise.all([
    readReportAssets(report.harekarLogo),
    acronymsForReport(report.items, [report.executiveSummary ?? ""]),
  ]);

  return renderReportWithLook(
    ReportDocument({
      date: report.date,
      dateLabel: formatCoverDate(report.date),
      kurdistanThreat: report.kurdistanThreat,
      iraqThreat: report.iraqThreat,
      politicalKurdistan: report.politicalKurdistan,
      politicalIraq: report.politicalIraq,
      weather: report.weather,
      executiveSummary: report.executiveSummary,
      items: report.items,
      governorates: report.governorates,
      withSources: report.withSources,
      logo,
      coverPhoto,
      clientLogo: report.clientLogo ?? null,
      emergency,
      emergencyEmail,
      acronyms,
    }),
    "daily",
    report.look,
  );
}
