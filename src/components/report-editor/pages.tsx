"use client";

import { createContext, useContext, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import EventEditor from "@/components/admin/EventEditor";
import { richOrPlain } from "@/lib/rich-text";
import { placesOf } from "@/lib/report-geo";
import { reportRegionOf, type NumberedEvent } from "@/lib/report-order";
import { mapGeometry, tint } from "@/lib/report-map-geometry";
import { blankStory, type ReportDraft } from "@/lib/report-draft";
import {
  DEFAULT_PAGE_TITLES,
  MATRIX_GROUPS,
  PAGE_H,
  PAGE_W,
  coverBoxesOf,
  isFixedPage,
  isPeriodKind,
  type LogoBox,
  type PresetDesign,
  type ReportElement,
} from "@/lib/report-design";
import {
  GOVERNORATES,
  REPORT_REGIONS,
  RISK_TRENDS,
  THREAT_LEVELS,
  type GovernorateKey,
  type ReportNewsItem,
  type ReportRegion,
  type RiskTrend,
  type ThreatLevel,
} from "@/lib/report-shape";
import { AbsoluteElement, FlowElement, ImagePicker, imageUrl, type ElementView } from "./elements";
import { CHead, CRow, CTable, ContactLines, CoverAcronyms, EventMapHtml, acronymsFor, dayLabel, fpt } from "./classic";
import { GOVERNORATE_LABEL, REPORT_REGION_HEADING } from "@/lib/pdf/report-labels";
import { SEVERITY, TREND, tagLine } from "@/lib/pdf/command-labels";
import { acronymColumns, type Acronym } from "@/lib/pdf/acronyms";

/**
 * The report editor's pages, as HTML A4 sheets in points (×scale), styled
 * from the design. Edit mode changes the report (cover fields in place,
 * stories, matrix); Design mode changes the preset (titles, pages, elements).
 * The Final report view shows the real PDF instead (`ReportEditor`).
 */

export type Mode = "edit" | "design";

export type PageCtx = {
  mode: Mode;
  draft: ReportDraft;
  design: PresetDesign;
  scale: number;
  numbered: NumberedEvent[];
  view: ElementView;
  selected: string | null;
  select: (id: string | null) => void;
  setPage: (key: string) => void;
  page: string;
  updateDraft: (fn: (d: ReportDraft) => ReportDraft) => void;
  updateDesign: (fn: (d: PresetDesign) => PresetDesign) => void;
  updateElement: (id: string, patch: Partial<ReportElement>) => void;
  clients: { id: string; name: string; hasLogo: boolean }[];
  /** The logo library; `v` changes when a logo's picture was replaced here (fresh copy, not the cached one). */
  logos: { id: string; name: string; v?: number }[];
  acronymCount: number;
  /** The acronym list, for the printed grid. */
  acronyms: Acronym[];
};

/** The Daily report in Harekar's own table design (the classic base). */
export const isClassicDaily = (ctx: PageCtx) => ctx.design.base === "classic" && !isPeriodKind(ctx.draft.kind);

/** True inside a run of sections that share pages (`FlowRun`): no sheet of their own. */
const JoinedContext = createContext(false);

/** A page's inner margins; none inside a run, where the run has the printed page's margins. */
function PagePad({ ctx, children }: { ctx: PageCtx; children: ReactNode }) {
  const joined = useContext(JoinedContext);
  return <div style={joined ? undefined : { padding: `${36 * ctx.scale}px ${40 * ctx.scale}px` }}>{children}</div>;
}

/** The printed page margins of the pages sections run on, in points (as the PDFs). */
function runMargins(ctx: PageCtx) {
  if (isPeriodKind(ctx.draft.kind) && ctx.design.base !== "command") return { top: 52, bottom: 58, x: 28 };
  if (ctx.design.base === "command") return { top: 58, bottom: 54, x: 36 };
  return { top: 14, bottom: 18, x: 14 };
}

const POLITICAL = ["Stable", "Acceptable", "Tense", "Unstable"];
const field = "w-full border border-transparent bg-transparent outline-none hover:border-[#c9a24a]/60 focus:border-[#c9a24a] focus:bg-white";

export const titleOf = (design: PresetDesign, key: string) =>
  key.startsWith("page:")
    ? (design.customPages.find((p) => `page:${p.id}` === key)?.title ?? "")
    : (design.pageTitles[key] ?? DEFAULT_PAGE_TITLES[key] ?? key);

/** The sections a story page holds. */
export function sectionsOf(key: string): ReportRegion[] {
  switch (key) {
    case "STORIES":
      return [...REPORT_REGIONS];
    case "KURDISTAN":
      return ["KURDISTAN_REGION"];
    case "IRAQ":
      return ["IRAQ_NORTH", "IRAQ_WIDE"];
    case "NORTH":
      return ["IRAQ_NORTH"];
    case "WIDE":
      return ["IRAQ_WIDE"];
    default:
      return [];
  }
}

export function Sheet({ ctx, pageKey, children, number }: { ctx: PageCtx; pageKey: string; children: ReactNode; number: number }) {
  const t = useTranslations("admin.reports.editor");
  const s = ctx.scale;
  const fixed = isFixedPage(pageKey);
  const font = `"RL-${ctx.design.style.font}", "Noto Naskh Arabic", serif`;
  const elements = elementsOn(ctx, pageKey);
  const joined = useContext(JoinedContext);
  if (joined) {
    return (
      <section
        data-page={pageKey}
        onPointerDown={() => {
          ctx.setPage(pageKey);
          ctx.select(null);
        }}
        className={`relative ${ctx.page === pageKey ? "outline outline-1 outline-offset-2 outline-[#c9a24a]/50" : ""}`}
      >
        {children}
      </section>
    );
  }
  return (
    <section
      data-page={pageKey}
      onPointerDown={() => {
        ctx.setPage(pageKey);
        ctx.select(null);
      }}
      className={`re-sheet relative mx-auto bg-white shadow-[0_2px_14px_rgba(0,0,0,0.16)] ${ctx.page === pageKey ? "ring-2 ring-[#c9a24a]/60" : ""}`}
      style={{
        width: PAGE_W * s,
        minHeight: PAGE_H * s,
        height: fixed ? PAGE_H * s : undefined,
        fontFamily: font,
        fontSize: 10 * s * (ctx.design.style.textSize / 100),
        color: ctx.design.style.colors.text,
        ["--s" as string]: s,
      }}
    >
      <span className="absolute -top-5 start-0 font-sans text-[11px] text-black/45">
        {t("pageNumber", { n: number })} · {pageKey === "COVER" ? t("pages.COVER") : titleOf(ctx.design, pageKey) || t("pages.custom")}
      </span>
      {children}
      {fixed &&
        elements.map(({ element, editable }) => (
          <AbsoluteElement
            key={element.id}
            element={element}
            scale={s}
            view={ctx.view}
            selected={ctx.selected === element.id}
            editable={editable}
            onSelect={() => {
              ctx.setPage(pageKey);
              ctx.select(element.id);
            }}
            onChange={(patch) => ctx.updateElement(element.id, patch)}
          />
        ))}
    </section>
  );
}

export function elementsOn(ctx: PageCtx, pageKey: string): { element: ReportElement; editable: boolean }[] {
  return [
    ...ctx.design.elements.filter((e) => e.page === pageKey).map((element) => ({ element, editable: ctx.mode === "design" })),
    ...ctx.draft.layout.elements.filter((e) => e.page === pageKey).map((element) => ({ element, editable: ctx.mode === "edit" })),
  ];
}

function Flow({ ctx, pageKey, anchor }: { ctx: PageCtx; pageKey: string; anchor: string }) {
  const list = elementsOn(ctx, pageKey).filter(({ element }) => element.anchor === anchor);
  if (list.length === 0) return null;
  return (
    <>
      {list.map(({ element, editable }) => (
        <FlowElement
          key={element.id}
          element={element}
          view={ctx.view}
          scale={ctx.scale}
          selected={ctx.selected === element.id}
          editable={editable}
          onSelect={() => {
            ctx.setPage(pageKey);
            ctx.select(element.id);
          }}
        />
      ))}
    </>
  );
}

/** A page title bar; in Design mode its text is the preset's to change. */
function Bar({ ctx, pageKey, chip }: { ctx: PageCtx; pageKey: string; chip?: ThreatLevel | null }) {
  const command = ctx.design.base === "command";
  const style = command
    ? { background: ctx.design.dark, color: "#fff", borderBottom: `2pt solid ${ctx.design.accent}` }
    : { background: ctx.design.style.colors.weeklyBar, color: ctx.design.style.colors.weeklyBarText };
  const title = titleOf(ctx.design, pageKey);
  return (
    <div className="flex items-center gap-2 font-bold tracking-wide" style={{ ...style, padding: `${5 * ctx.scale}px ${10 * ctx.scale}px`, fontSize: "1.15em" }}>
      {ctx.mode === "design" ? (
        <input
          value={title}
          onChange={(e) => {
            const value = e.target.value;
            ctx.updateDesign((d) =>
              pageKey.startsWith("page:")
                ? { ...d, customPages: d.customPages.map((p) => (`page:${p.id}` === pageKey ? { ...p, title: value } : p)) }
                : { ...d, pageTitles: { ...d.pageTitles, [pageKey]: value } },
            );
          }}
          className={`${field} flex-1 font-bold`}
          style={{ color: "inherit" }}
        />
      ) : (
        <span className="flex-1">{title}</span>
      )}
      {chip && <ThreatChip level={chip} colors={ctx.design.threatColors} />}
    </div>
  );
}

/** Weekly, Monthly and the other period reports drawn with the Daily report's look (`periodLook`). */
export const isPeriodDaily = (ctx: PageCtx) => isPeriodKind(ctx.draft.kind) && ctx.design.base === "classic" && ctx.design.periodLook === "daily";

/**
 * A page's title and its content: the title bar, or (period reports in the Daily look)
 * the Daily report's heading row with the content in its green cell, as printed.
 */
function SectionFrame({ ctx, pageKey, chip, children }: { ctx: PageCtx; pageKey: string; chip?: ThreatLevel | null; children: ReactNode }) {
  if (!isPeriodDaily(ctx)) {
    return (
      <>
        <Bar ctx={ctx} pageKey={pageKey} chip={chip} />
        {children}
      </>
    );
  }
  const s = ctx.scale;
  const title = titleOf(ctx.design, pageKey);
  return (
    <CTable scale={s}>
      <CHead scale={s} design={ctx.design}>
        {ctx.mode === "design" ? (
          <input
            value={title}
            onChange={(e) => {
              const value = e.target.value;
              ctx.updateDesign((d) =>
                pageKey.startsWith("page:")
                  ? { ...d, customPages: d.customPages.map((p) => (`page:${p.id}` === pageKey ? { ...p, title: value } : p)) }
                  : { ...d, pageTitles: { ...d.pageTitles, [pageKey]: value } },
              );
            }}
            className={`${field} text-center font-bold`}
            style={{ color: "inherit" }}
          />
        ) : (
          title
        )}
      </CHead>
      <CRow scale={s} design={ctx.design} label="">
        {children}
      </CRow>
    </CTable>
  );
}

function ThreatChip({ level, colors }: { level: ThreatLevel; colors: Record<ThreatLevel, string> }) {
  return (
    <span className="rounded-sm px-[0.6em] py-[0.1em] text-[0.8em] font-bold text-white" style={{ background: colors[level] }}>
      {level}
    </span>
  );
}

/* ---- cover ---------------------------------------------------------------------- */

/**
 * A logo or the photo on the cover. In Design mode it can be dragged and
 * resized (corner handle), and shows its own small toolbar on hover; the
 * box is kept in points, like the printed cover.
 */
function CoverBox({
  box,
  scale,
  movable,
  onChange,
  toolbar,
  className = "",
  style,
  label,
  children,
}: {
  box: LogoBox;
  scale: number;
  movable: boolean;
  onChange: (box: LogoBox) => void;
  toolbar?: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  label: string;
  children: ReactNode;
}) {
  const t = useTranslations("admin.reports.editor");
  const start = useRef<{ px: number; py: number; box: LogoBox; mode: "move" | "size" } | null>(null);
  const [live, setLive] = useState<LogoBox | null>(null);
  const b = live ?? box;
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

  function down(event: ReactPointerEvent, mode: "move" | "size") {
    if (!movable) return;
    // Buttons in the toolbar work as buttons, not as handles.
    if ((event.target as HTMLElement).closest("button, input, label")) return;
    event.stopPropagation();
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    start.current = { px: event.clientX, py: event.clientY, box, mode };
  }
  function move(event: ReactPointerEvent) {
    const s0 = start.current;
    if (!s0) return;
    const dx = (event.clientX - s0.px) / scale;
    const dy = (event.clientY - s0.py) / scale;
    const o = s0.box;
    setLive(
      s0.mode === "move"
        ? { ...o, x: clamp(o.x + dx, 0, PAGE_W - o.w), y: clamp(o.y + dy, 0, PAGE_H - o.h) }
        : { ...o, w: clamp(o.w + dx, 24, PAGE_W - o.x), h: clamp(o.h + dy, 16, PAGE_H - o.y) },
    );
  }
  function up() {
    if (start.current && live) onChange({ x: Math.round(live.x), y: Math.round(live.y), w: Math.round(live.w), h: Math.round(live.h) });
    start.current = null;
    setLive(null);
  }

  return (
    <div
      onPointerDown={(e) => down(e, "move")}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      aria-label={label}
      title={movable ? t("cover.dragHint") : undefined}
      className={`group absolute ${movable ? "cursor-move hover:outline-1 hover:outline-dashed hover:outline-[#c9a24a]" : ""} ${live ? "outline-2 outline-[#c9a24a] outline-solid" : ""} ${className}`}
      style={{ left: b.x * scale, top: b.y * scale, width: b.w * scale, height: b.h * scale, touchAction: movable ? "none" : undefined, zIndex: movable ? 20 : undefined, ...style }}
    >
      {children}
      {toolbar && (
        <div className="absolute start-0 top-full z-40 mt-0.5 hidden flex-wrap gap-1 font-sans text-[10px] group-hover:flex">{toolbar}</div>
      )}
      {movable && (
        <span
          onPointerDown={(e) => down(e, "size")}
          onPointerMove={move}
          onPointerUp={up}
          className="absolute -right-1.5 -bottom-1.5 hidden h-3 w-3 cursor-nwse-resize border border-white bg-[#c9a24a] group-hover:block"
          aria-label={t("element.resize")}
        />
      )}
    </div>
  );
}

const boxButton = "rounded border border-black/15 bg-white px-1.5 py-0.5 text-[10px] whitespace-nowrap text-[#8a6d1f] shadow-sm hover:bg-[#fbf6e6]";

export function CoverPage({ ctx }: { ctx: PageCtx }) {
  const t = useTranslations("admin.reports.editor");
  const a = useTranslations("admin.reports");
  const { draft, design, mode } = ctx;
  const s = ctx.scale;
  const edit = mode === "edit";
  const command = design.base === "command";
  const period = isPeriodKind(draft.kind);
  const set = (patch: Partial<ReportDraft>) => ctx.updateDraft((d) => ({ ...d, ...patch }));
  const setLayout = (patch: Partial<ReportDraft["layout"]>) => ctx.updateDraft((d) => ({ ...d, layout: { ...d.layout, ...patch } }));
  const title = draft.layout.title ?? design.coverTitle;
  const photoId = draft.layout.coverPhotoId ?? design.coverPhotoId;
  const photo = photoId ? imageUrl(photoId) : "/api/admin/report-settings/photo";
  const logoV = ctx.logos.find((l) => l.id === design.harekarLogoId)?.v;
  // As printed: in the design's logo colour (recoloured by the server, like the PDF's).
  const logoQuery = [logoV ? `v=${logoV}` : "", design.logoColor === "original" ? "" : `color=${design.logoColor}`].filter(Boolean).join("&");
  const logo =
    design.harekarLogoId || design.logoColor !== "original"
      ? `/api/admin/report-logos/${design.harekarLogoId ?? "original"}${logoQuery ? `?${logoQuery}` : ""}`
      : "/pdf/harekar-guarding-logo.png";
  const clientLogo = draft.layout.clientLogo;
  const clientLogoUrl = clientLogo
    ? "imageId" in clientLogo
      ? imageUrl(clientLogo.imageId)
      : `/api/admin/report-clients/${clientLogo.clientId}/logo`
    : null;
  const dateLabel = period ? `${draft.from} – ${draft.to}` : draft.date;
  const [logoMenu, setLogoMenu] = useState(false);
  const p = (n: number) => n * s;
  const designing = mode === "design";
  const boxes = coverBoxesOf(design, draft.kind);
  // A classic period cover keeps the client logo in its contact block until the design moves it.
  const clientBox: LogoBox = boxes.client ?? { x: 22, y: 570, w: 150, h: 50 };
  const photoOff = design.coverPhotoOff && !draft.layout.coverPhotoId;
  const setDesign = (patch: Partial<PresetDesign>) => ctx.updateDesign((d) => ({ ...d, ...patch }));
  // Where things sit, in points, as in the printed covers (report-document / command-document).
  // The logos and the photo are the design's boxes (`coverBoxesOf`), drawn by CoverBox below.
  const at = command
    ? {
        title: { right: p(clientLogoUrl ? 170 : 36), left: p(214), top: p(36) },
        posture: { left: p(36), top: p(178), width: p(262) },
      }
    : {
        title: { left: p(37), top: p(92), width: p(270) },
        posture: { left: p(28), top: p(158), width: p(280) },
      };
  const threats: [keyof ReportDraft, string][] = [
    ["kurdistanThreat", a("kurdistanThreat")],
    ["iraqThreat", a("iraqThreat")],
    ...(period ? ([["northThreat", t("cover.northThreat")]] as [keyof ReportDraft, string][]) : []),
  ];
  const threatSelect = (key: keyof ReportDraft) => {
    const value = draft[key] as ThreatLevel | null;
    return (
      <select
        value={value ?? ""}
        disabled={!edit}
        onChange={(e) => set({ [key]: (e.target.value || null) as ThreatLevel | null } as Partial<ReportDraft>)}
        className={`${field} w-auto py-0 font-bold`}
        style={{ color: value ? design.threatColors[value] : undefined }}
      >
        {key === "northThreat" && <option value="">{t("cover.fromMatrix")}</option>}
        {THREAT_LEVELS.map((level) => (
          <option key={level} value={level}>
            {a(`threat.${level}`)}
          </option>
        ))}
      </select>
    );
  };
  const textInput = (key: "politicalKurdistan" | "politicalIraq" | "weather", placeholder = "") => (
    <input
      list={key === "weather" ? undefined : "re-political"}
      value={draft[key]}
      readOnly={!edit}
      placeholder={edit ? placeholder : ""}
      onChange={(e) => set({ [key]: e.target.value } as Partial<ReportDraft>)}
      className={`${field} ${edit && key === "weather" && !draft.weather ? "placeholder:text-red-700/70" : ""}`}
    />
  );

  return (
    <Sheet ctx={ctx} pageKey="COVER" number={1}>
      {command && (
        <div className="absolute inset-x-0 top-0" style={{ height: p(150), background: design.dark, borderBottom: `${p(3)}px solid ${design.accent}` }} />
      )}
      {/* Harekar logo: moved and resized in Design mode */}
      <CoverBox
        box={boxes.harekar}
        scale={s}
        movable={designing}
        onChange={(box) => setDesign({ logoBox: box })}
        label={t("cover.harekarLogo")}
        style={command || !design.logoCard ? undefined : { boxShadow: `${p(4)}px ${p(4)}px 0 #d9d9d9` }}
        className={design.logoCard ? "bg-white" : ""}
        toolbar={
          designing && design.logoBox ? (
            <button type="button" className={boxButton} onClick={() => setDesign({ logoBox: null })}>
              {t("cover.resetPlace")}
            </button>
          ) : null
        }
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="Harekar" draggable={false} className="h-full w-full object-contain" style={{ padding: p(4) }} />
      </CoverBox>

      {/* client logo: off by default; its place is the design's */}
      <CoverBox
        box={clientBox}
        scale={s}
        movable={designing}
        onChange={(box) => setDesign({ clientLogoBox: box })}
        label={t("cover.clientLogoPlace")}
        toolbar={
          designing && design.clientLogoBox ? (
            <button type="button" className={boxButton} onClick={() => setDesign({ clientLogoBox: null })}>
              {t("cover.resetPlace")}
            </button>
          ) : null
        }
      >
        {designing && !clientLogoUrl && (
          <div className="flex h-full w-full items-center justify-center border border-dashed border-[#c9a24a] bg-white/70 text-center font-sans text-[10px] text-[#8a6d1f]">
            {t("cover.clientLogoPlace")}
          </div>
        )}
        {clientLogoUrl ? (
          <div className="group relative h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={clientLogoUrl} alt="" draggable={false} className="h-full w-full object-contain" />
            {edit && (
              <button
                type="button"
                onClick={() => setLayout({ clientLogo: null })}
                className="absolute -top-2 -right-2 hidden rounded bg-white px-1 font-sans text-[10px] text-red-700 shadow group-hover:block"
              >
                {t("cover.removeClientLogo")}
              </button>
            )}
          </div>
        ) : (
          edit && (
            <div className="relative h-full font-sans">
              <button
                type="button"
                onClick={() => setLogoMenu((v) => !v)}
                className="h-full w-full border border-dashed border-[#c9a24a] bg-white/90 text-[11px] text-[#8a6d1f] hover:bg-[#fbf6e6]"
              >
                {t("cover.addClientLogo")}
              </button>
              {logoMenu && (
                <div className="absolute end-0 top-full z-50 mt-1 w-56 space-y-1 border border-black/15 bg-white p-2 text-[11px] shadow-lg">
                  {ctx.clients
                    .filter((c) => c.hasLogo)
                    .map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setLayout({ clientLogo: { clientId: c.id } });
                          setLogoMenu(false);
                        }}
                        className="block w-full px-1 py-0.5 text-start hover:bg-[#fbf6e6]"
                      >
                        {c.name}
                      </button>
                    ))}
                  <ImagePicker
                    compact
                    label={t("cover.uploadLogo")}
                    onPicked={(image) => {
                      setLayout({ clientLogo: { imageId: image.id } });
                      setLogoMenu(false);
                    }}
                  />
                </div>
              )}
            </div>
          )
        )}
      </CoverBox>

      {/* title */}
      {command ? (
        <CommandTitle ctx={ctx} title={title} right={p(clientLogoUrl ? 170 : 36)} />
      ) : (
      <div className={`absolute ${command ? "text-end" : ""}`} style={at.title}>
        <textarea
          value={title}
          readOnly={!edit && mode !== "design"}
          onChange={(e) => (edit ? setLayout({ title: e.target.value }) : ctx.updateDesign((d) => ({ ...d, coverTitle: e.target.value })))}
          rows={Math.max(1, title.split("\n").length)}
          aria-label={t("cover.title")}
          className={`${field} resize-none ${command ? "text-end font-bold" : ""}`}
          style={{ fontSize: command ? "1.5em" : "1.3em", color: command ? "#fff" : design.style.colors.text, lineHeight: command ? 1.15 : 1.3 }}
        />
        <div className={`flex items-center gap-1 whitespace-nowrap ${command ? "justify-end" : ""}`} style={{ color: command ? design.accent : undefined, fontSize: command ? "1.1em" : "1.3em" }}>
          {!command && "Reporting Period: "}
          {edit && !period ? (
            <input
              type="date"
              value={draft.date}
              onChange={(e) => e.target.value && set({ date: e.target.value, from: e.target.value, to: e.target.value })}
              className={`${field} w-auto font-sans text-[0.8em]`}
            />
          ) : (
            dateLabel
          )}
        </div>
        {edit && draft.layout.title !== null && (
          <button type="button" onClick={() => setLayout({ title: null })} className="font-sans text-[10px] text-[#8a6d1f] underline">
            {t("cover.resetTitle")}
          </button>
        )}
      </div>
      )}

      {/* threat levels, political situation, weather */}
      {command ? (
        <CommandPosture ctx={ctx} threats={threats} threatSelect={threatSelect} textInput={textInput} style={at.posture} />
      ) : (
        <div className="absolute" style={at.posture}>
          <p className="mt-[13pt] mb-[8pt] font-bold underline">SECURITY HIGHLIGHTED</p>
          {threats.map(([key, label]) => (
            <p key={key} className="mb-[6pt] flex items-center gap-1 whitespace-nowrap">
              <span className="uppercase">{label}:</span> {threatSelect(key)}
            </p>
          ))}
          <p className="mt-[13pt] mb-[8pt] font-bold underline">POLITICAL HIGHLIGHTED:</p>
          <p className="mb-[6pt] flex items-center gap-1 whitespace-nowrap">
            <span className="shrink-0">POLITICAL SITUATION KURDISTAN:</span> {textInput("politicalKurdistan")}
          </p>
          <p className="mb-[6pt] flex items-center gap-1 whitespace-nowrap">
            <span className="shrink-0">POLITICAL SITUATION IRAQ WIDE:</span> {textInput("politicalIraq")}
          </p>
          <p className="mt-[13pt] flex items-center gap-1">
            <span className="shrink-0 font-bold underline">WEATHER CONDITIONS:</span> {textInput("weather", a("weatherPlaceholder"))}
          </p>
        </div>
      )}
      <datalist id="re-political">
        {POLITICAL.map((v) => (
          <option key={v} value={v} />
        ))}
      </datalist>

      {/* cover photo: moved, resized, replaced or removed in Design mode; replaced for one report in Edit */}
      {!(photoOff && !designing) && (
        <CoverBox
          box={boxes.photo}
          scale={s}
          movable={designing}
          onChange={(box) => setDesign({ photoBox: box })}
          label={t("coverPhoto")}
          style={command ? { border: `${p(3)}px solid ${design.dark}` } : { boxShadow: `${p(4)}px ${p(4)}px 0 #d9d9d9` }}
          toolbar={
            designing ? (
              <>
                {photoOff ? null : (
                  <button type="button" className={boxButton} onClick={() => setDesign({ coverPhotoOff: true, coverPhotoId: null })}>
                    {t("cover.removePhoto")}
                  </button>
                )}
                {design.photoBox && (
                  <button type="button" className={boxButton} onClick={() => setDesign({ photoBox: null })}>
                    {t("cover.resetPlace")}
                  </button>
                )}
              </>
            ) : edit && draft.layout.coverPhotoId ? (
              <button type="button" className={boxButton} onClick={() => setLayout({ coverPhotoId: null })}>
                {t("cover.usualPhoto")}
              </button>
            ) : null
          }
        >
          {photoOff ? (
            <div className="flex h-full w-full items-center justify-center border border-dashed border-[#c9a24a] bg-white/70 p-2 font-sans">
              <ImagePicker compact label={t("cover.addPhoto")} onPicked={(image) => setDesign({ coverPhotoId: image.id, coverPhotoOff: false })} />
            </div>
          ) : (
            <div className="h-full w-full overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo} alt="" draggable={false} className="h-full w-full object-cover" />
              {(edit || designing) && (
                <div className="absolute inset-x-2 bottom-2 hidden font-sans group-hover:block">
                  <ImagePicker
                    compact
                    label={t("cover.replacePhoto")}
                    onPicked={(image) => (edit ? setLayout({ coverPhotoId: image.id }) : setDesign({ coverPhotoId: image.id, coverPhotoOff: false }))}
                  />
                </div>
              )}
            </div>
          )}
        </CoverBox>
      )}

      {command ? (
        <>
          {/* executive summary, as printed: shaded box with a gold edge */}
          {(edit || draft.summary.trim()) && (
            <div
              className="absolute overflow-hidden"
              style={{ left: p(36), right: p(36), top: p(424), maxHeight: p(318), background: "#f5f6f8", borderLeft: `${p(3)}px solid ${design.accent}`, padding: `${p(8)}px ${p(10)}px` }}
            >
              <div className="font-bold" style={{ fontSize: p(9), color: design.dark, letterSpacing: p(1.5), marginBottom: p(4) }}>
                EXECUTIVE SUMMARY
              </div>
              <div className="text-justify" style={{ fontSize: p(9.5), lineHeight: 1.35 }}>
                <SummaryField ctx={ctx} />
              </div>
            </div>
          )}
          {/* emergency strip */}
          <CommandStrip ctx={ctx} />
        </>
      ) : (
        <>
          <div className="absolute" style={{ left: p(34), top: p(344), width: p(529), borderBottom: `${p(1.3)}px solid #000` }} />
          {!period && design.pages.some((x) => x.key === "ACRONYMS" && x.show) && (
            <>
              <CoverAcronyms scale={s} list={acronymsFor(ctx.acronyms, (edit ? draft.layout.acronymsPrint : null) ?? design.acronymsPrint, draft)} />
              {/* which acronyms print: an editing control, not printed */}
              {(edit || designing) && <AcronymChoice ctx={ctx} className="absolute" style={{ left: p(110), top: p(358) }} />}
            </>
          )}
          <div className="absolute" style={{ left: p(424), top: p(690), width: p(150), fontFamily: "Times New Roman, serif" }}>
            <div>SECURITY EMERGENCY #</div>
            <EmergencyFields ctx={ctx} stacked />
          </div>
        </>
      )}
    </Sheet>
  );
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "23 December 2026", as the PDF's cover. */
function coverDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return y && m && d ? `${d} ${MONTH_NAMES[m - 1]} ${y}` : day;
}

/** The Command cover's title, as printed: first line large and bold, the rest smaller; click to change it. */
function CommandTitle({ ctx, title, right }: { ctx: PageCtx; title: string; right: number }) {
  const t = useTranslations("admin.reports.editor");
  const { draft, design, mode } = ctx;
  const edit = mode === "edit";
  const [editing, setEditing] = useState(false);
  const p = (n: number) => n * ctx.scale;
  const period = isPeriodKind(draft.kind);
  const lines = title.split("\n").filter((l) => l.trim());
  const canChange = edit || mode === "design";
  return (
    <div className="absolute" style={{ left: p(214), right, top: p(36), color: "#fff" }}>
      {editing && canChange ? (
        <textarea
          autoFocus
          value={title}
          onBlur={() => setEditing(false)}
          onChange={(e) => (edit ? ctx.updateDraft((d) => ({ ...d, layout: { ...d.layout, title: e.target.value } })) : ctx.updateDesign((d) => ({ ...d, coverTitle: e.target.value })))}
          rows={Math.max(2, title.split("\n").length)}
          aria-label={t("cover.title")}
          className="w-full resize-none border border-[#c9a24a] bg-white/10 font-bold text-white outline-none"
          style={{ fontSize: p(13), lineHeight: 1.25 }}
        />
      ) : (
        <button
          type="button"
          aria-label={t("cover.title")}
          disabled={!canChange}
          onClick={() => setEditing(true)}
          className="block w-full border border-transparent text-start hover:border-[#c9a24a]/60"
        >
          {lines.map((line, i) => (
            <span key={i} className="block" style={{ fontSize: p(i === 0 ? 19 : 11.5), fontWeight: i === 0 ? 700 : 400, marginBottom: p(3), lineHeight: 1.2 }}>
              {line}
            </span>
          ))}
        </button>
      )}
      <div className="flex items-center gap-1 font-bold whitespace-nowrap" style={{ color: design.accent, fontSize: p(11), marginTop: p(4), letterSpacing: p(0.6) }}>
        {period ? "REPORTING PERIOD: " : "REPORTING DATE: "}
        {edit && !period ? (
          <input
            type="date"
            value={draft.date}
            onChange={(e) => e.target.value && ctx.updateDraft((d) => ({ ...d, date: e.target.value, from: e.target.value, to: e.target.value }))}
            className={`${field} w-auto font-sans text-[0.8em]`}
            style={{ color: "inherit", colorScheme: "dark" }}
          />
        ) : period ? (
          `${coverDay(draft.from)} – ${coverDay(draft.to)}`.toUpperCase()
        ) : (
          coverDay(draft.date).toUpperCase()
        )}
      </div>
      {edit && draft.layout.title !== null && (
        <button type="button" onClick={() => ctx.updateDraft((d) => ({ ...d, layout: { ...d.layout, title: null } }))} className="font-sans text-[10px] text-[#e9d6a4] underline">
          {t("cover.resetTitle")}
        </button>
      )}
    </div>
  );
}

/** The Command cover's posture, as printed: threat meters, political situation, weather. */
function CommandPosture({
  ctx,
  threats,
  threatSelect,
  textInput,
  style,
}: {
  ctx: PageCtx;
  threats: [keyof ReportDraft, string][];
  threatSelect: (key: keyof ReportDraft) => ReactNode;
  textInput: (key: "politicalKurdistan" | "politicalIraq" | "weather", placeholder?: string) => ReactNode;
  style: React.CSSProperties;
}) {
  const a = useTranslations("admin.reports");
  const { draft, design } = ctx;
  const p = (n: number) => n * ctx.scale;
  const head = (text: string, extra: React.CSSProperties) => (
    <div className="font-bold" style={{ fontSize: p(9), color: design.accent, letterSpacing: p(1.5), ...extra }}>
      {text}
    </div>
  );
  const LABEL: Record<string, string> = { kurdistanThreat: "KURDISTAN THREAT LEVEL", iraqThreat: "IRAQ-WIDE THREAT LEVEL", northThreat: "NORTH IRAQ THREAT LEVEL" };
  // The printed order: Kurdistan, North (period reports), Iraq-wide.
  const order = [...threats].sort(([x], [y]) => ["kurdistanThreat", "northThreat", "iraqThreat"].indexOf(x) - ["kurdistanThreat", "northThreat", "iraqThreat"].indexOf(y));
  return (
    <div className="absolute" style={style}>
      {head("SECURITY POSTURE", { marginBottom: p(8) })}
      {order.map(([key]) => {
        const level = draft[key] as ThreatLevel | null;
        const filled = level ? THREAT_LEVELS.indexOf(level) + 1 : 0;
        return (
          <div key={key} className="relative" style={{ marginBottom: p(12) }}>
            <div className="flex items-center justify-between" style={{ marginBottom: p(3) }}>
              <span style={{ fontSize: p(8.5), color: "#444", letterSpacing: p(0.5) }}>{LABEL[key] ?? key}</span>
              {/* the level word is the picker in Edit mode */}
              <span className="uppercase [&_select]:uppercase" style={{ fontSize: p(9) }}>{threatSelect(key)}</span>
            </div>
            <div className="flex" style={{ gap: p(3) }}>
              {THREAT_LEVELS.map((l, i) => (
                <span key={l} className="flex-1" style={{ height: p(7), background: i < filled && level ? design.threatColors[level] : "#d9dde3" }} />
              ))}
            </div>
          </div>
        );
      })}
      {head("POLITICAL SITUATION", { marginTop: p(4), marginBottom: p(6) })}
      {(
        [
          ["Kurdistan", "politicalKurdistan"],
          ["Iraq wide", "politicalIraq"],
        ] as const
      ).map(([label, key]) => (
        <div key={key} className="flex items-center" style={{ borderBottom: `${p(0.5)}px solid #d5d8dd`, padding: `${p(3)}px 0`, fontSize: p(9) }}>
          <span className="flex-1">{label}</span>
          <span className="w-1/2 text-end font-bold uppercase [&_input]:text-end [&_input]:uppercase">{textInput(key)}</span>
        </div>
      ))}
      {head("WEATHER", { marginTop: p(12), marginBottom: p(4) })}
      <div style={{ fontSize: p(9.5) }}>{textInput("weather", a("weatherPlaceholder"))}</div>
    </div>
  );
}

/** The Command cover's emergency strip, as printed; its numbers and email are the design's. */
function CommandStrip({ ctx }: { ctx: PageCtx }) {
  const { design } = ctx;
  const p = (n: number) => n * ctx.scale;
  const designing = ctx.mode === "design";
  return (
    <div
      className="absolute inset-x-0 bottom-0 flex items-center"
      style={{ height: p(78), background: design.dark, borderTop: `${p(3)}px solid ${design.accent}`, padding: `0 ${p(36)}px` }}
    >
      <div className="flex-1">
        <div className="font-bold" style={{ color: design.accent, fontSize: p(9), letterSpacing: p(1.5) }}>
          SECURITY EMERGENCY #
        </div>
        {designing ? (
          <input
            value={design.emergency.line}
            onChange={(e) => ctx.updateDesign((d) => ({ ...d, emergency: { ...d.emergency, line: e.target.value } }))}
            className={`${field} font-bold`}
            style={{ color: "#fff", fontSize: p(14), marginTop: p(2) }}
          />
        ) : (
          <div className="font-bold text-white" style={{ fontSize: p(14), marginTop: p(2) }}>
            {design.emergency.line}
          </div>
        )}
      </div>
      <div className="text-end">
        {designing ? (
          <textarea
            value={design.emergency.email}
            rows={2}
            onChange={(e) => ctx.updateDesign((d) => ({ ...d, emergency: { ...d.emergency, email: e.target.value } }))}
            className={`${field} resize-none text-end`}
            style={{ color: "#fff", fontSize: p(9.5) }}
          />
        ) : (
          <div className="whitespace-pre-line text-white" style={{ fontSize: p(9.5) }}>
            {design.emergency.email}
          </div>
        )}
        <div style={{ color: "#9aa3ae", fontSize: p(7.5), marginTop: p(3), letterSpacing: p(1) }}>WWW.HAREKARGROUP.COM</div>
      </div>
    </div>
  );
}

/** The executive summary, edited in place (Edit mode). */
export function SummaryField({ ctx }: { ctx: PageCtx }) {
  const a = useTranslations("admin.reports");
  const { draft } = ctx;
  if (ctx.mode !== "edit") {
    return <div className="re-rich" style={{ padding: 3 * ctx.scale }} dangerouslySetInnerHTML={{ __html: richOrPlain(draft.summary, draft.summaryHtml) }} />;
  }
  return (
    <div className="re-cover-summary" onPointerDown={(e) => e.stopPropagation()}>
      <RichTextEditor
        inline
        value={richOrPlain(draft.summary, draft.summaryHtml)}
        onChange={(html, plain) => ctx.updateDraft((d) => ({ ...d, summaryHtml: html, summary: plain }))}
        placeholder={a("executiveSummaryPlaceholder")}
        ariaLabel={a("executiveSummary")}
        minRows={4}
      />
    </div>
  );
}

/** The emergency line and email: the design's, changed in Design mode. */
function EmergencyFields({ ctx, stacked = false }: { ctx: PageCtx; stacked?: boolean }) {
  const { design } = ctx;
  const color = stacked ? undefined : "inherit";
  if (ctx.mode === "design") {
    return (
      <>
        <input
          value={design.emergency.line}
          onChange={(e) => ctx.updateDesign((d) => ({ ...d, emergency: { ...d.emergency, line: e.target.value } }))}
          className={field}
          style={{ color }}
        />
        <textarea
          value={design.emergency.email}
          rows={2}
          onChange={(e) => ctx.updateDesign((d) => ({ ...d, emergency: { ...d.emergency, email: e.target.value } }))}
          className={`${field} resize-none ${stacked ? "" : "text-end"} text-[0.85em]`}
          style={{ color: stacked ? design.style.colors.link : color }}
        />
      </>
    );
  }
  return (
    <>
      <span className={stacked ? "block" : ""}>{design.emergency.line}</span>
      <span className={`whitespace-pre-line ${stacked ? "block" : "text-end text-[0.85em]"}`} style={{ color: stacked ? design.style.colors.link : undefined }}>
        {design.emergency.email}
      </span>
    </>
  );
}

/* ---- story pages ------------------------------------------------------------------- */

export function StoriesPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  const sections = sectionsOf(pageKey);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const edit = ctx.mode === "edit";

  /** Moves story `from` (index in draft.items) into `section`, before story `before` (or to the section's end). */
  function move(from: number, section: ReportRegion, before: number | null) {
    ctx.updateDraft((d) => {
      const items = [...d.items];
      const [item] = items.splice(from, 1);
      const moved: ReportNewsItem = { ...item, section, region: section === "KURDISTAN_REGION" ? "KURDISTAN" : "IRAQ" };
      let at: number;
      if (before != null) {
        const target = d.items[before];
        at = items.indexOf(target);
      } else {
        const last = items.map((it, i) => [it, i] as const).filter(([it]) => reportRegionOf(it) === section).pop();
        at = last ? last[1] + 1 : items.length;
      }
      items.splice(at < 0 ? items.length : at, 0, moved);
      return { ...d, items };
    });
  }

  const chip = pageKey === "KURDISTAN" ? ctx.draft.kurdistanThreat : pageKey === "IRAQ" ? ctx.draft.iraqThreat : null;
  const classic = isClassicDaily(ctx) && pageKey === "STORIES";
  const s = ctx.scale;

  /** A section's stories, a drop target for dragged stories, and (Edit) its "+ Add story". */
  const sectionBody = (section: ReportRegion) => {
    const events = ctx.numbered.filter((e) => reportRegionOf(e.item) === section);
    return (
      <div
        onDragOver={(e) => {
          if (dragging == null) return;
          e.preventDefault();
          setOver(section);
        }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => {
          e.preventDefault();
          if (dragging != null) move(dragging, section, null);
          setDragging(null);
          setOver(null);
        }}
        className={`group/section relative ${over === section ? "bg-[#fbf6e6]" : ""}`}
        style={{ minHeight: classic && events.length === 0 ? 14 * s : undefined }}
      >
        {events.length === 0 && edit && <p className="py-1 font-sans text-[11px] text-black/40">{t("noStoriesHere")}</p>}
        {events.map(({ number: n, item }) => {
          const index = ctx.draft.items.indexOf(item);
          return (
            <div
              key={index}
              onDragOver={(e) => {
                if (dragging == null) return;
                e.preventDefault();
                e.stopPropagation();
                setOver(`${section}:${index}`);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (dragging != null && dragging !== index) move(dragging, section, index);
                setDragging(null);
                setOver(null);
              }}
              className={over === `${section}:${index}` ? "border-t-2 border-[#c9a24a]" : ""}
            >
              <StoryBlock
                ctx={ctx}
                index={index}
                number={n}
                item={item}
                onDragStart={() => setDragging(index)}
                onDragEnd={() => {
                  setDragging(null);
                  setOver(null);
                }}
              />
              <Flow ctx={ctx} pageKey={pageKey} anchor={`story:${n}`} />
            </div>
          );
        })}
        {edit && (
          // Not printed, so it takes no room: shown over the section's end on hover.
          <button
            type="button"
            onClick={() => ctx.updateDraft((d) => ({ ...d, items: [...d.items, blankStory(section === "KURDISTAN_REGION" ? "KURDISTAN" : "IRAQ", section)] }))}
            className={`${events.length === 0 ? "" : "absolute -bottom-2 start-1/2 hidden -translate-x-1/2 group-hover/section:block"} z-10 rounded border border-dashed border-[#c9a24a] bg-white px-2 py-0.5 font-sans text-[11px] text-[#8a6d1f] shadow-sm hover:bg-[#fbf6e6]`}
          >
            {t("addStory")}
          </button>
        )}
      </div>
    );
  };

  if (classic) {
    // As printed (report-document.tsx): one bordered table — Date, Summary, a heading row per section, the contact block.
    const { design } = ctx;
    const hasSummary = Boolean(ctx.draft.summary.trim()) || edit;
    return (
      <Sheet ctx={ctx} pageKey={pageKey} number={number}>
        <PagePad ctx={ctx}>
          <CTable scale={s}>
            <CRow scale={s} design={design} label="Date:">
              <b style={{ fontSize: fpt(s, design, 10) }}>{dayLabel(ctx.draft.date)}</b>
            </CRow>
            {hasSummary && (
              <CRow scale={s} design={design} label="Summary:">
                <div className="text-justify" style={{ fontSize: fpt(s, design, 8.6), lineHeight: 1.25 }}>
                  <SummaryField ctx={ctx} />
                </div>
              </CRow>
            )}
            {elementsOn(ctx, pageKey).some(({ element }) => element.anchor === "start") && (
              <CRow scale={s} design={design} label="">
                <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
              </CRow>
            )}
            {sections.map((section, i) => (
              <div key={section}>
                <CHead scale={s} design={design}>
                  {REPORT_REGION_HEADING[section]}
                </CHead>
                <CRow scale={s} design={design} label={i === 0 ? "Title:" : ""}>
                  {sectionBody(section)}
                </CRow>
              </div>
            ))}
            <CRow scale={s} design={design} label="">
              <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
              {ctx.mode === "design" ? (
                <textarea
                  value={design.contactBlock}
                  rows={Math.max(3, design.contactBlock.split("\n").length)}
                  aria-label={t("acronyms.contact")}
                  onChange={(e) => ctx.updateDesign((d) => ({ ...d, contactBlock: e.target.value }))}
                  className={`${field} resize-none font-bold`}
                  style={{ marginTop: 16 * s, fontSize: fpt(s, design, 11), lineHeight: 1.25 }}
                />
              ) : (
                <ContactLines scale={s} design={design} text={design.contactBlock} />
              )}
            </CRow>
          </CTable>
        </PagePad>
      </Sheet>
    );
  }

  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <PagePad ctx={ctx}>
        <SectionFrame ctx={ctx} pageKey={pageKey} chip={chip}>
        {pageKey === "STORIES" && ctx.design.base === "classic" && (
          <div className="mt-[6pt]">
            <span className="font-bold">{t("summaryLabel")}</span>
            <SummaryField ctx={ctx} />
          </div>
        )}
        <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
        {sections.map((section) => (
          <div key={section} style={{ marginTop: ctx.design.base === "command" ? 0 : 10 * s }}>
            {sections.length > 1 &&
              (ctx.design.base === "command" ? (
                // As printed: a small dark capitals line.
                <div className="font-bold uppercase" style={{ fontSize: fpt(s, ctx.design, 9), color: ctx.design.dark, letterSpacing: 1 * s, marginTop: 6 * s, marginBottom: 2 * s }}>
                  {REPORT_REGION_HEADING[section]}
                </div>
              ) : (
                <div className="font-bold" style={{ background: ctx.design.style.colors.headingRow, color: ctx.design.style.colors.headingRowText, padding: 3 * s }}>
                  {t(`sections.${section}`)}
                </div>
              ))}
            {sectionBody(section)}
          </div>
        ))}
        <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
        </SectionFrame>
      </PagePad>
    </Sheet>
  );
}

function StoryBlock({
  ctx,
  index,
  number,
  item,
  onDragStart,
  onDragEnd,
}: {
  ctx: PageCtx;
  index: number;
  number: number;
  item: ReportNewsItem;
  onDragStart: () => void;
  onDragEnd: () => void;
}) {
  const t = useTranslations("admin.reports.editor");
  const a = useTranslations("admin.reports");
  const edit = ctx.mode === "edit";
  const [details, setDetails] = useState(false);
  const update = (patch: Partial<ReportNewsItem>) =>
    ctx.updateDraft((d) => ({ ...d, items: d.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) }));
  const places = placesOf(item);
  const where = places
    .map((p) => [p.area, p.governorate ? a(`governorateNames.${p.governorate}`) : null].filter(Boolean).join(", "))
    .filter(Boolean)
    .join(" · ");
  const command = ctx.design.base === "command";
  const classic = isClassicDaily(ctx) || isPeriodDaily(ctx);
  // Period reports print their stories without numbers.
  const numbered = !isPeriodKind(ctx.draft.kind);
  const sc = ctx.scale;
  const body = edit ? (
    <div className="re-story-body text-justify" onPointerDown={(e) => e.stopPropagation()}>
      <RichTextEditor inline value={richOrPlain(item.body, item.bodyHtml)} onChange={(html, plain) => update({ body: plain, bodyHtml: html })} ariaLabel={item.title} minRows={2} />
    </div>
  ) : (
    <div className="re-rich text-justify" dangerouslySetInnerHTML={{ __html: richOrPlain(item.body, item.bodyHtml) }} />
  );
  const detailsBox = edit && details && (
    <div className="mt-1 border border-black/10 bg-[#fafaf7] p-2 font-sans text-xs" onPointerDown={(e) => e.stopPropagation()}>
      <EventEditor item={item} onChange={update} />
    </div>
  );

  const toolbar = edit && (
        <div className="absolute -top-3 end-0 z-20 hidden items-center gap-1 rounded border border-black/15 bg-white px-1 py-0.5 font-sans text-[11px] shadow group-focus-within:flex group-hover:flex">
          <span
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(index));
              onDragStart();
            }}
            onDragEnd={onDragEnd}
            className="cursor-grab px-1"
            title={t("story.drag")}
          >
            ⠿
          </span>
          <select
            value={item.section ?? ""}
            onChange={(e) => {
              const section = (e.target.value || null) as ReportRegion | null;
              update({ section, ...(section ? { region: section === "KURDISTAN_REGION" ? "KURDISTAN" : "IRAQ" } : {}) });
            }}
            title={t("story.scope")}
            className="border-0 bg-transparent text-[11px]"
          >
            <option value="">{t("story.auto")}</option>
            {REPORT_REGIONS.map((r) => (
              <option key={r} value={r}>
                {t(`sections.${r}`)}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => setDetails((v) => !v)} className="px-1 hover:text-[#8a6d1f]">
            {t("story.details")}
          </button>
          <button
            type="button"
            onClick={() => ctx.updateDraft((d) => ({ ...d, items: d.items.filter((_, i) => i !== index) }))}
            className="px-1 text-red-700"
          >
            {t("story.delete")}
          </button>
        </div>
  );

  if (command) {
    // As printed (command-document.tsx): number disc, tag line and severity, title, text, source.
    const sev = item.severity ? SEVERITY[item.severity] : null;
    return (
      <article className="group relative flex" style={{ borderBottom: `${0.6 * sc}px solid #d5d8dd`, padding: `${7 * sc}px 0` }}>
        {toolbar}
        <span className="flex shrink-0 items-center justify-center rounded-full font-bold text-white" style={{ width: 22 * sc, height: 22 * sc, background: ctx.design.dark, marginRight: 9 * sc, fontSize: fpt(sc, ctx.design, 9) }}>
          {number}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center" style={{ marginBottom: 2 * sc }}>
            <span className={`flex-1 uppercase ${edit && !where ? "font-sans font-semibold text-red-700" : ""}`} style={{ fontSize: fpt(sc, ctx.design, 7.5), color: edit && !where ? undefined : "#6b6b6b", letterSpacing: 0.5 * sc }}>
              {tagLine(item) || (edit ? t("story.noLocation") : "")}
            </span>
            {sev && (
              <span className="font-bold text-white" style={{ background: sev.color, fontSize: fpt(sc, ctx.design, 7), padding: `${1.5 * sc}px ${5 * sc}px` }}>
                {sev.label.toUpperCase()}
              </span>
            )}
          </div>
          {edit ? (
            <input value={item.title} placeholder={t("story.titlePlaceholder")} onChange={(e) => update({ title: e.target.value })} className={`${field} font-bold`} style={{ fontSize: fpt(sc, ctx.design, 10.5) }} />
          ) : (
            <div className="font-bold" style={{ fontSize: fpt(sc, ctx.design, 10.5), marginBottom: 3 * sc }}>
              {item.title}
            </div>
          )}
          <div style={{ fontSize: fpt(sc, ctx.design, 9), lineHeight: 1.32 }}>{body}</div>
          {item.url && (
            <div dir="ltr" className="truncate underline" style={{ fontSize: fpt(sc, ctx.design, 7.5), color: ctx.design.style.colors.link, marginTop: 2 * sc }}>
              Source: {item.url}
            </div>
          )}
          {detailsBox}
        </div>
      </article>
    );
  }

  if (classic) {
    // As printed: "1. Title" in bold, the text, the source link; the place and type print only on the map.
    return (
      <article className="group relative" style={{ marginBottom: 9 * sc }}>
        {toolbar}
        <div className="flex items-baseline font-bold" style={{ fontSize: fpt(sc, ctx.design, 9.6), marginBottom: 1 * sc, lineHeight: 1.2 }}>
          {numbered && <span className="shrink-0">{number}.&nbsp;</span>}
          {edit ? (
            <input value={item.title} placeholder={t("story.titlePlaceholder")} onChange={(e) => update({ title: e.target.value })} className={`${field} font-bold`} />
          ) : (
            <span>{item.title}</span>
          )}
        </div>
        {edit && !where && (
          <span className="absolute -top-1 end-0 z-10 rounded bg-red-50 px-1 font-sans text-[9px] font-semibold text-red-700 group-hover:hidden">{t("story.noLocation")}</span>
        )}
        <div style={{ fontSize: fpt(sc, ctx.design, 8.4), lineHeight: 1.22 }}>{body}</div>
        {item.url && (
          <div dir="ltr" className="truncate underline" style={{ fontSize: fpt(sc, ctx.design, 8), color: ctx.design.style.colors.link, marginTop: 1 * sc }}>
            {item.url}
          </div>
        )}
        {detailsBox}
      </article>
    );
  }

  return (
    <article className="group relative" style={{ padding: `${6 * ctx.scale}px 0`, borderBottom: "0.5pt solid rgba(0,0,0,0.15)" }}>
      {toolbar}
      <div className="flex items-start gap-[0.5em]">
        <span
          className="shrink-0 text-center font-bold"
          style={
            command
              ? { background: ctx.design.dark, color: ctx.design.accent, minWidth: "1.8em", padding: "0.1em 0" }
              : { minWidth: "1.6em" }
          }
        >
          {number}
          {command ? "" : "."}
        </span>
        <div className="min-w-0 flex-1">
          {edit ? (
            <input value={item.title} placeholder={t("story.titlePlaceholder")} onChange={(e) => update({ title: e.target.value })} className={`${field} font-bold`} />
          ) : (
            <div className="font-bold">{item.title}</div>
          )}
          <div className={`text-[0.85em] ${where ? "text-black/60" : edit ? "font-sans font-semibold text-red-700" : "text-black/40"}`}>
            {where || (edit ? t("story.noLocation") : "")}
            {item.severity ? ` · ${item.severity}` : ""}
            {item.classification ? ` · ${item.classification}` : ""}
          </div>
          {body}
          {item.url && (
            <div dir="ltr" className="truncate text-[0.8em]" style={{ color: ctx.design.style.colors.link }}>
              {item.url}
            </div>
          )}
          {detailsBox}
        </div>
      </div>
    </article>
  );
}

/* ---- event map ------------------------------------------------------------------- */

export function MapPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  const a = useTranslations("admin.reports");
  const total = ctx.numbered.length;
  const located = ctx.numbered.filter((e) => placesOf(e.item).some((p) => p.governorate || (p.latitude != null && p.longitude != null))).length;
  const g = mapGeometry({ width: 500, height: 430, focus: "iraq", events: ctx.numbered, risk: ctx.view.risk, threatColors: ctx.design.threatColors });
  if (isClassicDaily(ctx)) {
    if (total === 0) return null;
    const s = ctx.scale;
    const { design } = ctx;
    const fills = Object.fromEntries(Object.entries(ctx.view.risk).map(([key, level]) => [key, tint(design.threatColors[level as ThreatLevel], 0.45)]));
    const none = mapGeometry({ width: 494, height: 380, focus: "iraq", risk: ctx.view.risk, threatColors: design.threatColors });
    // As printed (report-document.tsx): heading row, Date, then the map, its key and list on white.
    return (
      <Sheet ctx={ctx} pageKey={pageKey} number={number}>
        <PagePad ctx={ctx}>
          <CTable scale={s}>
            <CHead scale={s} design={design}>
              Daily Event Map
            </CHead>
            <CRow scale={s} design={design} label="Date:">
              <b style={{ fontSize: fpt(s, design, 10) }}>{dayLabel(ctx.draft.date)}</b>
            </CRow>
            <CRow scale={s} design={design} label="">
              <div className={`font-bold ${located < total && ctx.mode === "edit" ? "text-red-700" : ""}`} style={{ fontSize: 9 * s, marginBottom: 4 * s }}>
                {located} of {total} {total === 1 ? "story has" : "stories have"} a location
              </div>
              <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
              <div className="bg-white" style={{ padding: 4 * s }}>
                {located > 0 ? (
                  <EventMapHtml scale={s} events={ctx.numbered} width={494} fills={fills} />
                ) : (
                  <svg viewBox={`0 0 ${none.width} ${none.height}`} width={494 * s} height={380 * s}>
                    {none.polygons.map((poly) => (
                      <polygon key={poly.key} points={poly.points} fill={poly.fill} stroke={poly.stroke} strokeWidth={poly.strokeWidth} />
                    ))}
                    <polygon points={none.border} fill="none" stroke="#3d3a1e" strokeWidth={1.2} />
                  </svg>
                )}
                <div className="flex" style={{ gap: 10 * s, marginTop: 5 * s }}>
                  {THREAT_LEVELS.map((level) => (
                    <span key={level} className="flex items-center" style={{ gap: 3 * s, fontSize: 7 * s }}>
                      <span className="inline-block" style={{ width: 12 * s, height: 7 * s, background: tint(design.threatColors[level], 0.45), border: `${0.4 * s}px solid #a8977a` }} />
                      {level} risk
                    </span>
                  ))}
                </div>
              </div>
              <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
            </CRow>
          </CTable>
        </PagePad>
      </Sheet>
    );
  }
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <PagePad ctx={ctx}>
        <SectionFrame ctx={ctx} pageKey={pageKey}>
        <p className={`mt-[4pt] font-bold ${located < total && ctx.mode === "edit" ? "text-red-700" : ""}`}>{t("map.count", { located, total })}</p>
        <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
        <svg viewBox={`0 0 ${g.width} ${g.height}`} className="w-full">
          {g.polygons.map((p) => (
            <polygon key={p.key} points={p.points} fill={p.fill} stroke={p.stroke} strokeWidth={p.strokeWidth} />
          ))}
          <polygon points={g.border} fill="none" stroke="#3d3a1e" strokeWidth={1.2} />
          {g.pins.map((pin, i) => (
            <g key={i}>
              <circle cx={pin.x} cy={pin.y} r={7} fill="#b3261e" stroke="#fff" strokeWidth={1} />
              <text x={pin.x} y={pin.y + 3} fontSize={8} textAnchor="middle" fill="#fff" fontWeight={700}>
                {pin.number}
              </text>
            </g>
          ))}
        </svg>
        <div className="flex flex-wrap gap-3 text-[0.85em]">
          {THREAT_LEVELS.map((level) => (
            <span key={level} className="flex items-center gap-1">
              <span className="inline-block h-[0.9em] w-[1.4em]" style={{ background: tint(ctx.design.threatColors[level], 0.45) }} />
              {a(`threat.${level}`)}
            </span>
          ))}
        </div>
        <table className="mt-[6pt] w-full border-collapse text-[0.85em]">
          <thead>
            <tr style={{ background: ctx.design.base === "command" ? ctx.design.dark : ctx.design.style.colors.headingRow, color: ctx.design.base === "command" ? "#fff" : undefined }}>
              <th className="border border-black/25 px-1">#</th>
              <th className="border border-black/25 px-1 text-start">{t("map.event")}</th>
              <th className="border border-black/25 px-1 text-start">{t("map.location")}</th>
              <th className="border border-black/25 px-1">{t("map.severity")}</th>
            </tr>
          </thead>
          <tbody>
            {ctx.numbered.map(({ number: n, item }) => {
              const place = placesOf(item)[0];
              const where = place ? [place.area, place.governorate ? a(`governorateNames.${place.governorate}`) : null].filter(Boolean).join(", ") : "";
              return (
                <tr key={n}>
                  <td className="border border-black/25 px-1 text-center">{n}</td>
                  <td className="border border-black/25 px-1">{item.title}</td>
                  <td className={`border border-black/25 px-1 ${!where && ctx.mode === "edit" ? "font-sans text-red-700" : ""}`}>{where || (ctx.mode === "edit" ? t("story.noLocation") : "—")}</td>
                  <td className="border border-black/25 px-1 text-center">{item.severity ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
        </SectionFrame>
      </PagePad>
    </Sheet>
  );
}

/* ---- risk matrix ------------------------------------------------------------------ */

export function MatrixPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  const a = useTranslations("admin.reports");
  const edit = ctx.mode === "edit";
  const hidden = new Set(ctx.draft.layout.hiddenGovernorates);
  const row = (key: GovernorateKey) => ctx.draft.governorates.find((g) => g.governorate === key)!;
  const update = (key: GovernorateKey, patch: Partial<ReportDraft["governorates"][number]>) =>
    ctx.updateDraft((d) => ({ ...d, governorates: d.governorates.map((g) => (g.governorate === key ? { ...g, ...patch } : g)) }));
  const toggle = (key: GovernorateKey) =>
    ctx.updateDraft((d) => {
      const set = new Set(d.layout.hiddenGovernorates);
      if (set.has(key)) set.delete(key);
      else set.add(key);
      return { ...d, layout: { ...d.layout, hiddenGovernorates: GOVERNORATES.map((g) => g.key).filter((k) => set.has(k)) } };
    });
  const command = ctx.design.base === "command";
  if (isClassicDaily(ctx) || command) {
    const s = ctx.scale;
    const { design } = ctx;
    // Text-sized controls, so a row is as tall as its printed row.
    const plain = "block h-[1.2em] w-full appearance-none border border-transparent bg-transparent p-0 leading-[1.2] outline-none hover:border-[#c9a24a]/60 focus:border-[#c9a24a] focus:bg-white disabled:opacity-100";
    const widths = command ? ["22%", "16%", "14%", "48%"] : ["20%", "14%", "13%", "53%"];
    // Hidden rows do not print: Edit shows them faded (to show again), Design leaves them out.
    const groups = (
      <>
              {MATRIX_GROUPS.map((group) => {
                const keys = group.governorates.filter((key) => edit || !hidden.has(key));
                if (keys.length === 0) return null;
                return (
                  <div key={group.key}>
                    <div
                      className={`font-bold ${command ? "uppercase" : ""}`}
                      style={command ? { fontSize: fpt(s, design, 9), color: design.dark, letterSpacing: 0.8 * s, marginTop: 8 * s, marginBottom: 2 * s } : { fontSize: fpt(s, design, 8.5), marginTop: 6 * s, marginBottom: 2 * s }}
                    >
                      {group.label}
                    </div>
                    <div className="flex font-bold" style={{ borderBottom: command ? `${1 * s}px solid ${design.dark}` : `${0.75 * s}px solid #000`, paddingBottom: 2 * s, fontSize: fpt(s, design, command ? 7.5 : 7.4) }}>
                      {["Governorate", command ? "Threat" : "Risk", "Trend", "Driver"].map((h, i) => (
                        <span key={h} style={{ width: widths[i] }}>
                          {h}
                        </span>
                      ))}
                    </div>
                    {keys.map((key) => {
                      const r = row(key);
                      const off = hidden.has(key);
                      return (
                        <div key={key} className={`group/row relative flex items-center ${off ? "opacity-35" : ""}`} style={{ borderBottom: `${0.4 * s}px solid ${command ? "#d5d8dd" : "#9a9a9a"}`, padding: `${command ? 2.5 * s : 2 * s}px 0`, lineHeight: 1.2 }}>
                          <span className="font-bold" style={{ width: widths[0], fontSize: fpt(s, design, command ? 8.5 : 8) }}>
                            {GOVERNORATE_LABEL[key]}
                          </span>
                          <span style={{ width: widths[1] }}>
                            <select value={r.risk} disabled={!edit} onChange={(e) => update(key, { risk: e.target.value as ThreatLevel })} className={`${plain} font-bold ${command ? "w-auto text-white" : ""}`}
                              style={command ? { fontSize: fpt(s, design, 7.5), background: design.threatColors[r.risk], padding: `0 ${5 * s}px`, height: "auto" } : { fontSize: fpt(s, design, 8) }}
                            >
                              {THREAT_LEVELS.map((level) => (
                                <option key={level} value={level}>
                                  {level}
                                </option>
                              ))}
                            </select>
                          </span>
                          <span style={{ width: widths[2] }}>
                            <select value={r.trend} disabled={!edit} onChange={(e) => update(key, { trend: e.target.value as RiskTrend })} className={plain} style={{ fontSize: fpt(s, design, command ? 8.5 : 8) }}>
                              {RISK_TRENDS.map((trend) => (
                                <option key={trend} value={trend}>
                                  {command ? TREND[trend] : { RISING: "Rising", STABLE: "Stable", EASING: "Falling" }[trend]}
                                </option>
                              ))}
                            </select>
                          </span>
                          <span style={{ width: widths[3] }}>
                            <input value={edit ? r.driver : r.driver || "—"} readOnly={!edit} placeholder="—" onChange={(e) => update(key, { driver: e.target.value })} className={plain} style={{ fontSize: fpt(s, design, command ? 8.2 : 7.8) }} />
                          </span>
                          {edit && (
                            <button
                              type="button"
                              onClick={() => toggle(key)}
                              className={`absolute end-0 font-sans text-[10px] text-[#8a6d1f] underline ${off ? "" : "hidden group-hover/row:block"}`}
                            >
                              {off ? t("matrix.show") : t("matrix.hide")}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
      </>
    );
    if (command) {
      // As printed (command-document.tsx): the bar, then each group with its column heads.
      return (
        <Sheet ctx={ctx} pageKey={pageKey} number={number}>
          <PagePad ctx={ctx}>
            <SectionFrame ctx={ctx} pageKey={pageKey}>
              <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
              {groups}
              <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
            </SectionFrame>
          </PagePad>
        </Sheet>
      );
    }
    // As printed (report-document.tsx): a heading row, Date, then each group with its own column heads.
    return (
      <Sheet ctx={ctx} pageKey={pageKey} number={number}>
        <PagePad ctx={ctx}>
          <CTable scale={s}>
            <CHead scale={s} design={design}>
              Governorate Risk Matrix
            </CHead>
            <CRow scale={s} design={design} label="Date:">
              <b style={{ fontSize: fpt(s, design, 10) }}>{dayLabel(ctx.draft.date)}</b>
            </CRow>
            <CRow scale={s} design={design} label="">
              <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
              {groups}
              <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
            </CRow>
          </CTable>
        </PagePad>
      </Sheet>
    );
  }
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <PagePad ctx={ctx}>
        <SectionFrame ctx={ctx} pageKey={pageKey}>
        <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
        <table className="mt-[6pt] w-full border-collapse text-[0.9em]">
          <tbody>
            {MATRIX_GROUPS.map((group) => (
              <FragmentRows key={group.key}>
                <tr>
                  <td
                    colSpan={edit ? 5 : 4}
                    className="border border-black/25 px-1 font-bold"
                    style={{ background: command ? ctx.design.dark : ctx.design.style.colors.headingRow, color: command ? ctx.design.accent : ctx.design.style.colors.headingRowText }}
                  >
                    {t(`matrixGroups.${group.key}`)}
                  </td>
                </tr>
                {group.governorates.map((key) => {
                  const r = row(key);
                  const off = hidden.has(key);
                  return (
                    <tr key={key} className={off ? "opacity-35" : ""}>
                      <td className="border border-black/25 px-1" style={{ width: "22%" }}>
                        {a(`governorateNames.${key}`)}
                        {off && <span className="ms-1 font-sans text-[10px] text-black/60">({t("matrix.hidden")})</span>}
                      </td>
                      <td className="border border-black/25 px-0.5" style={{ width: "16%", background: tint(ctx.design.threatColors[r.risk], 0.6) }}>
                        <select value={r.risk} disabled={!edit} onChange={(e) => update(key, { risk: e.target.value as ThreatLevel })} className={`${field} font-bold`}>
                          {THREAT_LEVELS.map((level) => (
                            <option key={level} value={level}>
                              {a(`threat.${level}`)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="border border-black/25 px-0.5" style={{ width: "13%" }}>
                        <select value={r.trend} disabled={!edit} onChange={(e) => update(key, { trend: e.target.value as RiskTrend })} className={field}>
                          {RISK_TRENDS.map((trend) => (
                            <option key={trend} value={trend}>
                              {{ RISING: "↑", STABLE: "→", EASING: "↓" }[trend]} {a(`trend.${trend}`)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="border border-black/25 px-0.5">
                        <input value={r.driver} readOnly={!edit} placeholder={edit ? a("governorateDriverPlaceholder") : ""} onChange={(e) => update(key, { driver: e.target.value })} className={field} />
                      </td>
                      {edit && (
                        <td className="border border-black/25 px-0.5 text-center font-sans" style={{ width: "8%" }}>
                          <button type="button" onClick={() => toggle(key)} className="text-[10px] text-[#8a6d1f] underline" title={off ? t("matrix.show") : t("matrix.hide")}>
                            {off ? t("matrix.show") : t("matrix.hide")}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </FragmentRows>
            ))}
          </tbody>
        </table>
        <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
        </SectionFrame>
      </PagePad>
    </Sheet>
  );
}

function FragmentRows({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/* ---- acronyms, summary and the pages printed from Report settings ------------------- */

/** "All acronyms" or "only those used": this report's choice in Edit, the design's in Design. */
function AcronymChoice({ ctx, className = "", style }: { ctx: PageCtx; className?: string; style?: React.CSSProperties }) {
  const t = useTranslations("admin.reports.editor");
  const edit = ctx.mode === "edit";
  const value = edit ? (ctx.draft.layout.acronymsPrint ?? "") : ctx.design.acronymsPrint;
  return (
    <label className={`flex items-center gap-1 font-sans text-[10px] text-black/60 ${className}`} style={style} onPointerDown={(e) => e.stopPropagation()}>
      {t("acronyms.print")}
      <select
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          if (edit) ctx.updateDraft((d) => ({ ...d, layout: { ...d.layout, acronymsPrint: v === "used" || v === "all" ? v : null } }));
          else ctx.updateDesign((d) => ({ ...d, acronymsPrint: v === "used" ? "used" : "all" }));
        }}
        className="border border-black/20 bg-white px-0.5 py-0 text-[10px]"
      >
        {edit && <option value="">{t("acronyms.asDesign")}</option>}
        <option value="all">{t("acronyms.all")}</option>
        <option value="used">{t("acronyms.used")}</option>
      </select>
    </label>
  );
}

export function AcronymsPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  const s = ctx.scale;
  const command = ctx.design.base === "command";
  const list = acronymsFor(ctx.acronyms, (ctx.mode === "edit" ? ctx.draft.layout.acronymsPrint : null) ?? ctx.design.acronymsPrint, ctx.draft);
  const columns = acronymColumns(list, Math.min(3, Math.max(1, list.length)));
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <PagePad ctx={ctx}>
        <SectionFrame ctx={ctx} pageKey={pageKey}>
        <AcronymChoice ctx={ctx} className="mb-1" />
        <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
        {/* As printed: three columns (command: plain rows; period: a bordered table). */}
        <div className="flex" style={command ? { gap: 10 * s } : { borderTop: `${0.6 * s}px solid #000`, borderLeft: `${0.6 * s}px solid #000` }}>
          {columns.map((column, i) => (
            <div key={i} className="min-w-0 flex-1" style={command ? undefined : { borderRight: `${0.6 * s}px solid #000` }}>
              {column.map((entry) =>
                command ? (
                  <div key={entry.term} className="flex" style={{ borderBottom: `${0.4 * s}px solid #d5d8dd`, padding: `${2 * s}px 0`, fontSize: fpt(s, ctx.design, 7.6) }}>
                    <b style={{ width: 46 * s, color: ctx.design.dark }} className="shrink-0">
                      {entry.term}
                    </b>
                    <span style={{ color: "#333" }}>{entry.definition}</span>
                  </div>
                ) : (
                  <div key={entry.term} style={{ fontSize: fpt(s, ctx.design, 8.2), padding: `${1.6 * s}px ${3 * s}px`, borderBottom: `${0.6 * s}px solid #000` }}>
                    <b>{entry.term}</b> - {entry.definition}
                  </div>
                ),
              )}
            </div>
          ))}
        </div>
        {list.length === 0 && <p className="font-sans text-xs text-black/50">{t("acronyms.note", { count: ctx.acronymCount })}</p>}
        <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
        {command && (
          <div style={{ marginTop: 18 * s, borderTop: `${2 * s}px solid ${ctx.design.accent}`, paddingTop: 8 * s, fontSize: fpt(s, ctx.design, 9), lineHeight: 1.35 }}>
            {ctx.mode === "design" ? (
              <textarea
                value={ctx.design.contactBlock}
                rows={6}
                aria-label={t("acronyms.contact")}
                onChange={(e) => ctx.updateDesign((d) => ({ ...d, contactBlock: e.target.value }))}
                className={`${field} resize-none`}
              />
            ) : (
              <p className="whitespace-pre-line">{ctx.design.contactBlock}</p>
            )}
          </div>
        )}
        </SectionFrame>
      </PagePad>
    </Sheet>
  );
}

export function SummaryPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <PagePad ctx={ctx}>
        <SectionFrame ctx={ctx} pageKey={pageKey}>
        <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
        <div className="mt-2">
          <span className="font-bold">{t("cover.summary")}</span>
          <SummaryField ctx={ctx} />
        </div>
        <p className="mt-3 font-sans text-[11px] text-black/50">{t("summaryNote")}</p>
        <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
        </SectionFrame>
      </PagePad>
    </Sheet>
  );
}

export function SettingsPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <PagePad ctx={ctx}>
        <SectionFrame ctx={ctx} pageKey={pageKey}>
        <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
        <p className="mt-3 font-sans text-xs text-black/55">{t(pageKey === "AOR" ? "aorNote" : "fromSettings")}</p>
        <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
        </SectionFrame>
      </PagePad>
    </Sheet>
  );
}

export function CustomPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  const empty = elementsOn(ctx, pageKey).length === 0;
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <PagePad ctx={ctx}>
        <SectionFrame ctx={ctx} pageKey={pageKey}>
        {empty && <p className="mt-6 text-center font-sans text-xs text-black/40">{t("customEmpty")}</p>}
        </SectionFrame>
      </PagePad>
    </Sheet>
  );
}

export function PageView({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  if (pageKey.startsWith("page:")) return <CustomPage ctx={ctx} pageKey={pageKey} number={number} />;
  if (sectionsOf(pageKey).length > 0) return <StoriesPage ctx={ctx} pageKey={pageKey} number={number} />;
  switch (pageKey) {
    case "MAP":
      return <MapPage ctx={ctx} pageKey={pageKey} number={number} />;
    case "MATRIX":
      return <MatrixPage ctx={ctx} pageKey={pageKey} number={number} />;
    case "ACRONYMS":
      return <AcronymsPage ctx={ctx} pageKey={pageKey} number={number} />;
    case "SUMMARY":
      return <SummaryPage ctx={ctx} pageKey={pageKey} number={number} />;
    default:
      return <SettingsPage ctx={ctx} pageKey={pageKey} number={number} />;
  }
}

/**
 * Sections that share pages in the PDF (`flowGroups`), drawn the same way:
 * one sheet with the printed page margins, the sections one after another,
 * and a dashed line where each A4 page ends. The PDF moves a story or the
 * map that does not fit to the next page, so a line is where a page ends
 * at most, not exactly.
 */
export function FlowRun({ ctx, keys, first }: { ctx: PageCtx; keys: string[]; first: number }) {
  const t = useTranslations("admin.reports.editor");
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const s = ctx.scale;
  const m = runMargins(ctx);
  // The content height one printed page holds.
  const bodyH = (PAGE_H - m.top - m.bottom) * s;
  const contentH = Math.max(0, height - (m.top + m.bottom) * s);
  const pages = Math.max(1, Math.ceil(contentH / bodyH - 0.01));
  const font = `"RL-${ctx.design.style.font}", "Noto Naskh Arabic", serif`;
  const names = keys.map((key) => titleOf(ctx.design, key) || key).join(" · ");
  return (
    <div
      ref={ref}
      className="re-sheet relative mx-auto bg-white shadow-[0_2px_14px_rgba(0,0,0,0.16)]"
      style={{
        width: PAGE_W * s,
        minHeight: PAGE_H * s,
        padding: `${m.top * s}px ${m.x * s}px ${m.bottom * s}px`,
        fontFamily: font,
        fontSize: 10 * s * (ctx.design.style.textSize / 100),
        color: ctx.design.style.colors.text,
        ["--s" as string]: s,
      }}
    >
      <span className="absolute -top-5 start-0 font-sans text-[11px] text-black/45">
        {t("pageNumber", { n: first })} · {names}
      </span>
      <JoinedContext.Provider value={true}>
        {keys.map((key, i) => (
          <div key={key} style={i > 0 ? { marginTop: 12 * s } : undefined}>
            <PageView ctx={ctx} pageKey={key} number={first} />
          </div>
        ))}
      </JoinedContext.Provider>
      {Array.from({ length: pages - 1 }, (_, i) => (
        <div
          key={i}
          aria-hidden
          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-sky-500/60"
          style={{ top: m.top * s + bodyH * (i + 1) }}
        >
          <span className="absolute end-1 top-0.5 rounded bg-white/85 px-1 font-sans text-[10px] text-sky-700">{t("pageNumber", { n: first + i + 1 })}</span>
        </div>
      ))}
    </div>
  );
}
