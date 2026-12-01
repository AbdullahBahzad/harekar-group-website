import { readFile } from "node:fs/promises";
import path from "node:path";
import { Font, renderToBuffer } from "@react-pdf/renderer";
import { ReportDocument, type ReportPdfItem } from "./report-document";
import { loadCoverPhoto } from "@/lib/report-settings-store";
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
  ],
});

/**
 * The cover assets, read once per render rather than embedded in the
 * component tree — `@react-pdf/renderer`'s `<Image>` wants raw bytes, and
 * reading a public asset from disk is the one thing a document component
 * (shared with nothing server-only in mind) should not do itself.
 */
const LOGO_PATH = path.join(process.cwd(), "public", "pdf", "harekar-guarding-logo.png");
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

/** Harekar's logo and the cover photo, for any report document. */
export async function readReportAssets(): Promise<{ logo: Buffer; coverPhoto: Buffer }> {
  // The photo uploaded in Report settings, otherwise the template's own.
  const [logo, uploaded] = await Promise.all([readFile(LOGO_PATH), loadCoverPhoto()]);
  return { logo, coverPhoto: uploaded?.data ?? (await readFile(COVER_PHOTO_PATH)) };
}

export { formatCoverDate };

export async function renderReportPdf(
  report: RenderReportPdfInput,
): Promise<Buffer> {
  const { logo, coverPhoto } = await readReportAssets();

  return renderToBuffer(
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
    }),
  );
}
