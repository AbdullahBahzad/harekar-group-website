"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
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
};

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
  const logo = design.harekarLogoId ? `/api/admin/report-logos/${design.harekarLogoId}${logoV ? `?v=${logoV}` : ""}` : "/pdf/harekar-guarding-logo.png";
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
        style={command ? undefined : { boxShadow: `${p(4)}px ${p(4)}px 0 #d9d9d9` }}
        className="bg-white"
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

      {/* threat levels, political situation, weather */}
      {command ? (
        <div className="absolute" style={at.posture}>
          <table className="w-full border-collapse">
            <tbody>
              {threats.map(([key, label]) => (
                <tr key={key}>
                  <td className="border border-black/25 font-bold" style={{ background: design.style.colors.labelCell, padding: p(4), width: "45%" }}>
                    {label}
                  </td>
                  <td className="border border-black/25" style={{ padding: p(2) }}>
                    {threatSelect(key)}
                  </td>
                </tr>
              ))}
              {(
                [
                  ["politicalKurdistan", a("politicalKurdistan")],
                  ["politicalIraq", a("politicalIraq")],
                  ["weather", a("weather")],
                ] as const
              ).map(([key, label]) => (
                <tr key={key}>
                  <td className="border border-black/25 font-bold" style={{ background: design.style.colors.labelCell, padding: p(4) }}>
                    {label}
                  </td>
                  <td className="border border-black/25" style={{ padding: p(2) }}>
                    {textInput(key, key === "weather" ? a("weatherPlaceholder") : "")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
          {/* executive summary */}
          <div className="absolute" style={{ left: p(28), right: p(28), top: p(period ? 520 : 498), bottom: p(70) }}>
            <div className="font-bold" style={{ background: design.dark, color: design.accent, padding: p(3) }}>
              {t("cover.summary")}
            </div>
            <SummaryField ctx={ctx} />
          </div>
          {/* emergency strip */}
          <div
            className="absolute inset-x-0 flex items-center justify-between font-bold"
            style={{ bottom: 0, height: p(48), background: design.dark, color: "#fff", padding: `0 ${p(28)}px` }}
          >
            <EmergencyFields ctx={ctx} />
          </div>
        </>
      ) : (
        <>
          <div className="absolute" style={{ left: p(34), top: p(344), width: p(529), borderBottom: `${p(1.3)}px solid #000` }} />
          {!period && design.pages.some((x) => x.key === "ACRONYMS" && x.show) && (
            <div className="absolute flex items-center justify-center border border-black/40 font-sans text-xs text-black/50" style={{ left: p(30), top: p(380), width: p(554), height: p(290) }}>
              {t("acronyms.note", { count: ctx.acronymCount })}
            </div>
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
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <div style={{ padding: `${36 * ctx.scale}px ${40 * ctx.scale}px` }}>
        <Bar ctx={ctx} pageKey={pageKey} chip={chip} />
        {pageKey === "STORIES" && ctx.design.base === "classic" && (
          <div className="mt-[6pt]">
            <span className="font-bold">{t("summaryLabel")}</span>
            <SummaryField ctx={ctx} />
          </div>
        )}
        <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
        {sections.map((section) => {
          const events = ctx.numbered.filter((e) => reportRegionOf(e.item) === section);
          return (
            <div
              key={section}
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
              className={over === section ? "bg-[#fbf6e6]" : ""}
              style={{ marginTop: 10 * ctx.scale }}
            >
              {sections.length > 1 && (
                <div className="font-bold" style={{ background: ctx.design.style.colors.headingRow, color: ctx.design.style.colors.headingRowText, padding: 3 * ctx.scale }}>
                  {t(`sections.${section}`)}
                </div>
              )}
              {events.length === 0 && <p className="py-2 font-sans text-[11px] text-black/40">{t("noStoriesHere")}</p>}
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
                <button
                  type="button"
                  onClick={() =>
                    ctx.updateDraft((d) => ({ ...d, items: [...d.items, blankStory(section === "KURDISTAN_REGION" ? "KURDISTAN" : "IRAQ", section)] }))
                  }
                  className="mt-1 w-full border border-dashed border-[#c9a24a]/70 py-1 font-sans text-[11px] text-[#8a6d1f] hover:bg-[#fbf6e6]"
                >
                  {t("addStory")}
                </button>
              )}
            </div>
          );
        })}
        <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
        {!edit && <p className="mt-3 font-sans text-[11px] text-black/40">{t("storiesInEditMode")}</p>}
      </div>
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

  return (
    <article className="group relative" style={{ padding: `${6 * ctx.scale}px 0`, borderBottom: "0.5pt solid rgba(0,0,0,0.15)" }}>
      {edit && (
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
      )}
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
          {edit ? (
            <div className="re-story-body text-justify" onPointerDown={(e) => e.stopPropagation()}>
              <RichTextEditor inline value={richOrPlain(item.body, item.bodyHtml)} onChange={(html, plain) => update({ body: plain, bodyHtml: html })} ariaLabel={item.title} minRows={2} />
            </div>
          ) : (
            <div className="re-rich text-justify" dangerouslySetInnerHTML={{ __html: richOrPlain(item.body, item.bodyHtml) }} />
          )}
          {item.url && (
            <div dir="ltr" className="truncate text-[0.8em]" style={{ color: ctx.design.style.colors.link }}>
              {item.url}
            </div>
          )}
          {edit && details && (
            <div className="mt-1 border border-black/10 bg-[#fafaf7] p-2 font-sans text-xs" onPointerDown={(e) => e.stopPropagation()}>
              <EventEditor item={item} onChange={update} />
            </div>
          )}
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
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <div style={{ padding: `${36 * ctx.scale}px ${40 * ctx.scale}px` }}>
        <Bar ctx={ctx} pageKey={pageKey} />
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
      </div>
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
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <div style={{ padding: `${36 * ctx.scale}px ${40 * ctx.scale}px` }}>
        <Bar ctx={ctx} pageKey={pageKey} />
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
      </div>
    </Sheet>
  );
}

function FragmentRows({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/* ---- acronyms, summary and the pages printed from Report settings ------------------- */

export function AcronymsPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  const edit = ctx.mode === "edit";
  const value = edit ? (ctx.draft.layout.acronymsPrint ?? "") : ctx.design.acronymsPrint;
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <div style={{ padding: `${36 * ctx.scale}px ${40 * ctx.scale}px` }}>
        <Bar ctx={ctx} pageKey={pageKey} />
        <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
        <div className="mt-2 space-y-2 font-sans text-xs text-black/70">
          <p>{t("acronyms.note", { count: ctx.acronymCount })}</p>
          {ctx.design.base === "classic" && ctx.draft.kind === "DAILY" && <p>{t("acronyms.onCover")}</p>}
          <label className="flex items-center gap-2">
            {t("acronyms.print")}
            <select
              value={value}
              onChange={(e) => {
                const v = e.target.value;
                if (edit) ctx.updateDraft((d) => ({ ...d, layout: { ...d.layout, acronymsPrint: v === "used" || v === "all" ? v : null } }));
                else ctx.updateDesign((d) => ({ ...d, acronymsPrint: v === "used" ? "used" : "all" }));
              }}
              className="border border-black/20 bg-white px-1 py-0.5"
            >
              {edit && <option value="">{t("acronyms.asDesign")}</option>}
              <option value="all">{t("acronyms.all")}</option>
              <option value="used">{t("acronyms.used")}</option>
            </select>
          </label>
          {ctx.design.base === "command" && (
            <div>
              <p className="font-semibold">{t("acronyms.contact")}</p>
              {ctx.mode === "design" ? (
                <textarea
                  value={ctx.design.contactBlock}
                  rows={6}
                  onChange={(e) => ctx.updateDesign((d) => ({ ...d, contactBlock: e.target.value }))}
                  className="w-full border border-black/20 p-1"
                />
              ) : (
                <p className="whitespace-pre-line">{ctx.design.contactBlock}</p>
              )}
            </div>
          )}
        </div>
        <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
      </div>
    </Sheet>
  );
}

export function SummaryPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <div style={{ padding: `${36 * ctx.scale}px ${40 * ctx.scale}px` }}>
        <Bar ctx={ctx} pageKey={pageKey} />
        <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
        <div className="mt-2">
          <span className="font-bold">{t("cover.summary")}</span>
          <SummaryField ctx={ctx} />
        </div>
        <p className="mt-3 font-sans text-[11px] text-black/50">{t("summaryNote")}</p>
        <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
      </div>
    </Sheet>
  );
}

export function SettingsPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <div style={{ padding: `${36 * ctx.scale}px ${40 * ctx.scale}px` }}>
        <Bar ctx={ctx} pageKey={pageKey} />
        <Flow ctx={ctx} pageKey={pageKey} anchor="start" />
        <p className="mt-3 font-sans text-xs text-black/55">{t(pageKey === "AOR" ? "aorNote" : "fromSettings")}</p>
        <Flow ctx={ctx} pageKey={pageKey} anchor="end" />
      </div>
    </Sheet>
  );
}

export function CustomPage({ ctx, pageKey, number }: { ctx: PageCtx; pageKey: string; number: number }) {
  const t = useTranslations("admin.reports.editor");
  const empty = elementsOn(ctx, pageKey).length === 0;
  return (
    <Sheet ctx={ctx} pageKey={pageKey} number={number}>
      <div style={{ padding: `${36 * ctx.scale}px ${40 * ctx.scale}px` }}>
        <Bar ctx={ctx} pageKey={pageKey} />
        {empty && <p className="mt-6 text-center font-sans text-xs text-black/40">{t("customEmpty")}</p>}
      </div>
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
