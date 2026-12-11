"use client";

import { useTranslations } from "next-intl";
import {
  DEFAULT_REPORT_STYLE,
  REPORT_FONTS,
  STYLE_COLOR_GROUPS,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  sameStyle,
  type ReportFontKey,
  type ReportStyle,
  type StyleColorKey,
} from "@/lib/report-style";

/**
 * Colours, font and text size of the report PDFs (`lib/report-style.ts`),
 * with a small live preview drawn in the same font and colours. Used in
 * Report settings (the default) and in History's export box (one download).
 */

/** The PDF font files, loaded in the browser so the preview shows the real font. */
const FONT_FILES: Record<ReportFontKey, string> = {
  Caladea: "Caladea",
  Carlito: "Carlito",
  PTSerif: "PT_Serif-Web",
  PTSans: "PT_Sans-Web",
  Lato: "Lato",
};
const FONT_FACES = Object.entries(FONT_FILES)
  .map(
    ([family, file]) =>
      `@font-face{font-family:"RL-${family}";src:url(/pdf/fonts/${file}-Regular.ttf);font-display:swap}` +
      `@font-face{font-family:"RL-${family}";src:url(/pdf/fonts/${file}-Bold.ttf);font-weight:700;font-display:swap}`,
  )
  .join("");

/** WCAG contrast ratio of two #rrggbb colours (1 = same, 21 = black on white). */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Text on its background, as printed: each pair is checked for readability. */
const PAIRS: [text: StyleColorKey | "white", background: StyleColorKey | "white"][] = [
  ["text", "white"],
  ["headingRowText", "headingRow"],
  ["text", "labelCell"],
  ["text", "contentCell"],
  ["link", "contentCell"],
  ["weeklyBarText", "weeklyBar"],
  ["assessmentBarText", "assessmentBar"],
  ["assessmentHeading", "white"],
];

export function ReportLookEditor({ value, onChange }: { value: ReportStyle; onChange: (next: ReportStyle) => void }) {
  const t = useTranslations("admin.reports.look");
  const setColor = (key: StyleColorKey, color: string) => onChange({ ...value, colors: { ...value.colors, [key]: color } });
  const c = value.colors;
  const font = `"RL-${value.font}", serif`;
  const size = (px: number) => `${(px * value.textSize) / 100}px`;
  const colorOf = (key: StyleColorKey | "white") => (key === "white" ? "#ffffff" : c[key]);
  // Below 3:1 text is hard to read in print (the originals are all well above).
  const hard = PAIRS.filter(([fg, bg]) => contrast(colorOf(fg), colorOf(bg)) < 3);

  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
      <style>{FONT_FACES}</style>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-bone/60 mb-1 block text-[11px]">{t("font")}</span>
            <select
              value={value.font}
              onChange={(e) => onChange({ ...value, font: e.target.value as ReportFontKey })}
              className="border-bone/16 bg-white text-bone focus:border-gold min-h-9 w-full rounded-md border px-2 text-xs outline-none"
            >
              {REPORT_FONTS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-bone/60 mb-1 block text-[11px]">
              {t("textSize")}: <strong className="text-bone">{value.textSize}%</strong>
            </span>
            <input
              type="range"
              min={TEXT_SIZE_MIN}
              max={TEXT_SIZE_MAX}
              step={5}
              value={value.textSize}
              onChange={(e) => onChange({ ...value, textSize: Number(e.target.value) })}
              className="accent-gold w-full"
            />
          </label>
        </div>
        <p className="text-bone/45 text-[10px]">{t("textSizeHint")}</p>

        {STYLE_COLOR_GROUPS.map(({ group, keys }) => (
          <div key={group}>
            <p className="text-bone/70 mb-1 text-[11px] font-semibold">{t(`groups.${group}`)}</p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {keys.map((key) => (
                <label key={key} className="border-bone/12 flex min-h-9 items-center gap-2 rounded-md border bg-white px-2 text-[11px]">
                  <input
                    type="color"
                    value={c[key]}
                    onChange={(e) => setColor(key, e.target.value)}
                    className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                    aria-label={t(`colors.${key}`)}
                  />
                  <span className="text-bone/80 flex-1">{t(`colors.${key}`)}</span>
                  {c[key] !== DEFAULT_REPORT_STYLE.colors[key] && (
                    <button
                      type="button"
                      onClick={() => setColor(key, DEFAULT_REPORT_STYLE.colors[key])}
                      title={t("originalColor")}
                      className="text-bone/45 hover:text-gold-deep cursor-pointer text-[10px] underline"
                    >
                      {t("undoColor")}
                    </button>
                  )}
                </label>
              ))}
            </div>
          </div>
        ))}

        <button
          type="button"
          disabled={sameStyle(value, DEFAULT_REPORT_STYLE)}
          onClick={() => onChange(DEFAULT_REPORT_STYLE)}
          className="border-bone/26 text-bone/75 hover:border-gold min-h-8 cursor-pointer rounded-md border bg-white px-2.5 text-[11px] disabled:cursor-default disabled:opacity-40"
        >
          {t("original")}
        </button>
      </div>

      {/* Live preview: a slice of each report, in the chosen look. */}
      <div className="space-y-2" aria-label={t("preview")}>
        <p className="text-bone/60 text-[11px]">{t("preview")}</p>
        {hard.length > 0 && (
          <p role="status" className="bg-status-critical/8 text-status-critical rounded-md px-2.5 py-1.5 text-[11px]">
            {t("hardToRead", { parts: hard.map(([fg]) => (fg === "white" ? "" : t(`colors.${fg}`))).filter(Boolean).join(", ") })}
          </p>
        )}
        <div className="border-bone/16 space-y-3 rounded-md border bg-white p-3 shadow-sm" style={{ fontFamily: font, color: c.text }}>
          <div>
            <p className="text-bone/45 mb-1 font-sans text-[9px] uppercase">{t("groups.daily")}</p>
            <div style={{ border: `1px solid ${c.text}` }}>
              <div style={{ background: c.headingRow, color: c.headingRowText, textAlign: "center", fontWeight: 700, fontSize: size(12), padding: "2px 0", borderBottom: `1px solid ${c.text}` }}>
                Kurdistan Region of Iraq
              </div>
              <div style={{ display: "flex" }}>
                <div style={{ background: c.labelCell, width: (40 * Math.max(100, value.textSize)) / 100, fontWeight: 700, fontSize: size(9), padding: 3, borderRight: `1px solid ${c.text}` }}>
                  Title:
                </div>
                <div style={{ background: c.contentCell, flex: 1, padding: "3px 6px" }}>
                  <div style={{ fontWeight: 700, fontSize: size(10) }}>1. Erbil hosts trade delegation</div>
                  <div style={{ fontSize: size(9), lineHeight: 1.25 }}>A trade delegation met officials in Erbil to discuss border crossings.</div>
                  <div style={{ fontSize: size(8.5), color: c.link, textDecoration: "underline" }}>https://example.com/story</div>
                </div>
              </div>
            </div>
          </div>
          <div>
            <p className="text-bone/45 mb-1 font-sans text-[9px] uppercase">{t("groups.weekly")}</p>
            <div style={{ background: c.weeklyBar, color: c.weeklyBarText, fontWeight: 700, fontSize: size(11), padding: "2px 6px" }}>1.0 GENERAL SUMMARY</div>
            <div style={{ fontSize: size(9), padding: "3px 2px" }}>The Kurdish region of Iraq remains politically stable…</div>
          </div>
          <div>
            <p className="text-bone/45 mb-1 font-sans text-[9px] uppercase">{t("groups.assessment")}</p>
            <div style={{ background: c.assessmentBar, color: c.assessmentBarText, fontWeight: 700, fontSize: size(11), padding: "2px 6px", textDecoration: "underline" }}>
              2.0 EVENTS - MAP
            </div>
            <div style={{ color: c.assessmentHeading, fontWeight: 700, fontSize: size(10), padding: "4px 2px 0", textDecoration: "underline" }}>SECURITY HIGHLIGHTS</div>
          </div>
        </div>
      </div>
    </div>
  );
}
