"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { ReportLookEditor } from "@/components/admin/ReportLookEditor";
import { orderReportEvents } from "@/lib/report-order";
import { blankStory, type ReportDraft } from "@/lib/report-draft";
import {
  REPORT_KINDS,
  builtInPages,
  defaultDesign,
  isFixedPage,
  isPeriodKind,
  LOGO_COLORS,
  PERIOD_LOOKS,
  newElement,
  newId,
  printedPages,
  EDIT_MODE_ELEMENTS,
  type ElementType,
  type PresetDesign,
  type ReportElement,
  type ReportKind,
} from "@/lib/report-design";
import { THREAT_LEVELS, type GovernorateKey, type ThreatLevel } from "@/lib/report-shape";
import type { PresetSummary } from "@/lib/report-presets";
import { loadPresets, presetAction, renderDraft } from "@/app/[locale]/admin/sources/editor-actions";
import { deleteReportLogo, replaceReportLogo, uploadReportLogo } from "@/app/[locale]/admin/sources/settings-actions";
import { ElementPanel, ImagePicker, uploadImage, type ElementView } from "./elements";
import type { Acronym } from "@/lib/pdf/acronyms";
import { flowGroups } from "@/lib/report-flow";
import { CoverPage, FlowRun, PageView, sectionsOf, titleOf, type Mode, type PageCtx } from "./pages";

/**
 * The report editor (client brief "Harekar report editor", 22 Dec 2026).
 *
 * Three views: Edit (the report's content, in place on its pages), Design
 * (the preset: look, pages, titles, contacts, elements) and Final report —
 * the real PDF rendered from the unsaved draft on the server, so what is
 * seen there is exactly what is downloaded, emailed and shown in the portal.
 *
 * The editor is controlled: the draft lives with the caller (the Daily
 * console or the period editor), which saves it. Design changes are saved
 * to the preset from here (full admins only).
 */

type View = Mode | "final";
type Snapshot = { draft: ReportDraft; design: PresetDesign };

const FONT_FACES = ["Caladea", "Carlito", "PT_Serif-Web:PTSerif", "PT_Sans-Web:PTSans", "Lato"]
  .map((entry) => {
    const [file, family = file] = entry.split(":");
    return (
      `@font-face{font-family:"RL-${family}";src:url(/pdf/fonts/${file}-Regular.ttf);font-display:swap}` +
      `@font-face{font-family:"RL-${family}";src:url(/pdf/fonts/${file}-Bold.ttf);font-weight:700;font-display:swap}`
    );
  })
  .join("");

const EDITOR_CSS = `
.re-rich b,.re-rich strong{font-weight:700}.re-rich i,.re-rich em{font-style:italic}.re-rich u{text-decoration:underline}
.re-rich mark{background:#fff2a8}.re-rich ul{list-style:disc;padding-inline-start:1.4em}.re-rich ol{list-style:decimal;padding-inline-start:1.4em}
.re-rich p{margin:0 0 .3em}
.re-story-body [contenteditable],.re-cover-summary [contenteditable]{font-family:inherit}
`;

export type ReportEditorProps = {
  draft: ReportDraft;
  onChange: (draft: ReportDraft) => void;
  onSave: () => void;
  onDiscard: () => void;
  saving: boolean;
  canSave: boolean;
  saveLabel: string;
  /** Before-you-publish checks, shown above Save. */
  checks?: ReactNode;
  /** A line above the pages (e.g. "Editing the report of …"). */
  notice?: ReactNode;
  /** Extra controls in the top bar (the period editor's client choice). */
  toolbar?: ReactNode;
  clients: { id: string; name: string; hasLogo: boolean }[];
  logos: { id: string; name: string }[];
  acronymCount: number;
  /** The acronym list, for the printed grid. */
  acronyms?: Acronym[];
};

export default function ReportEditor(props: ReportEditorProps) {
  const t = useTranslations("admin.reports.editor");
  const { draft, onChange } = props;
  const kind = draft.kind;
  const [view, setView] = useState<View>("edit");
  const [presets, setPresets] = useState<PresetSummary[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  /** The design being changed in Design mode; null = the preset's own, unchanged. */
  const [edited, setEdited] = useState<PresetDesign | null>(null);
  const [page, setPage] = useState("COVER");
  const [selected, setSelected] = useState<string | null>(null);
  const [scale, setScale] = useState(1.2);
  const [withSources, setWithSources] = useState(true);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // The logo library, changed here too (upload, replace, delete).
  const [logos, setLogos] = useState<{ id: string; name: string; v?: number }[]>(props.logos);
  // Full screen covers the admin menu; hiding the side panels gives the page the whole width.
  const [full, setFull] = useState(false);
  const [panels, setPanels] = useState(true);
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement)?.isContentEditable) setFull(false);
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [full]);
  const [message, setMessage] = useState<string | null>(null);

  /* ---- presets ---- */
  const presetId = draft.layout.presetId;
  const current = presets.find((p) => p.id === presetId) ?? presets.find((p) => p.isDefault) ?? null;
  const fallback = defaultDesign(kind, "classic");
  const design = edited ?? current?.design ?? fallback;
  const designDirty = edited !== null;
  useEffect(() => {
    let live = true;
    loadPresets(kind)
      .then((list) => {
        if (!live) return;
        setPresets(list.presets);
        setCanEdit(list.canEdit);
      })
      .catch(() => setMessage("loadFailed"));
    return () => {
      live = false;
    };
  }, [kind]);

  /* ---- undo / redo ---- */
  const [history, setHistory] = useState<{ past: Snapshot[]; future: Snapshot[] }>({ past: [], future: [] });
  /** A burst of changes (typing) is one undo step: a new step starts after a 0.7 s pause. */
  const burst = useRef<ReturnType<typeof setTimeout> | null>(null);
  function remember() {
    if (burst.current) clearTimeout(burst.current);
    else {
      const snap: Snapshot = { draft, design };
      setHistory((h) => ({ past: [...h.past.slice(-99), snap], future: [] }));
    }
    burst.current = setTimeout(() => {
      burst.current = null;
    }, 700);
  }
  function endBurst() {
    if (burst.current) clearTimeout(burst.current);
    burst.current = null;
  }
  function restore(to: Snapshot) {
    onChange(to.draft);
    if (to.design !== design) setEdited(to.design);
  }
  function undo() {
    const prev = history.past.at(-1);
    if (!prev) return;
    const snap: Snapshot = { draft, design };
    setHistory((h) => ({ past: h.past.slice(0, -1), future: [...h.future, snap] }));
    endBurst();
    restore(prev);
  }
  function redo() {
    const next = history.future.at(-1);
    if (!next) return;
    const snap: Snapshot = { draft, design };
    setHistory((h) => ({ past: [...h.past, snap], future: h.future.slice(0, -1) }));
    endBurst();
    restore(next);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const k = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || (k !== "z" && k !== "y")) return;
      const target = e.target as HTMLElement | null;
      // Inside a text field the browser's own undo is the right one.
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      e.preventDefault();
      if (k === "y" || e.shiftKey) redo();
      else undo();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const updateDraft = (fn: (d: ReportDraft) => ReportDraft) => {
    remember();
    onChange(fn(draft));
  };
  const updateDesign = (fn: (d: PresetDesign) => PresetDesign) => {
    if (!canEdit) return;
    remember();
    setEdited(fn(design));
  };

  /* ---- elements ---- */
  const allElements = [...design.elements, ...draft.layout.elements];
  const selectedElement = allElements.find((e) => e.id === selected) ?? null;
  const selectedInDesign = selectedElement ? design.elements.some((e) => e.id === selectedElement.id) : false;
  function updateElement(id: string, patch: Partial<ReportElement>) {
    if (design.elements.some((e) => e.id === id)) updateDesign((d) => ({ ...d, elements: d.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
    else updateDraft((d) => ({ ...d, layout: { ...d.layout, elements: d.layout.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) } }));
  }
  function deleteElement(id: string) {
    if (design.elements.some((e) => e.id === id)) updateDesign((d) => ({ ...d, elements: d.elements.filter((e) => e.id !== id) }));
    else updateDraft((d) => ({ ...d, layout: { ...d.layout, elements: d.layout.elements.filter((e) => e.id !== id) } }));
    setSelected(null);
  }

  const pages = ["COVER", ...printedPages(design)];
  const { numbered } = orderReportEvents(draft.items);
  const risk = Object.fromEntries(draft.governorates.map((g) => [g.governorate, g.risk])) as Partial<Record<GovernorateKey, ThreatLevel>>;
  const elementView: ElementView = { events: numbered, risk, threatColors: design.threatColors, accent: design.base === "command" ? design.dark : "#3d3a1e" };

  function insert(type: ElementType | "story" | "page", at?: { x: number; y: number }, imageId?: string) {
    const mode = view === "final" ? "edit" : view;
    if (type === "story") {
      const section = sectionsOf(page)[0] ?? null;
      updateDraft((d) => ({ ...d, items: [...d.items, blankStory(section === "KURDISTAN_REGION" || !section ? "KURDISTAN" : "IRAQ", section)] }));
      return;
    }
    if (type === "page") {
      const id = newId("pg");
      updateDesign((d) => ({ ...d, customPages: [...d.customPages, { id, title: t("newPageTitle") }], pages: [...d.pages, { key: `page:${id}`, show: true }] }));
      setPage(`page:${id}`);
      return;
    }
    if (mode === "edit" && !EDIT_MODE_ELEMENTS.includes(type)) return;
    const target = type === "pagebreak" && isFixedPage(page) ? (pages.find((p) => !isFixedPage(p)) ?? page) : page;
    const element = { ...newElement(type, target, at), ...(imageId ? { imageId } : {}) };
    if (mode === "design") updateDesign((d) => ({ ...d, elements: [...d.elements, element] }));
    else updateDraft((d) => ({ ...d, layout: { ...d.layout, elements: [...d.layout.elements, element] } }));
    setSelected(element.id);
  }

  // Paste or drop a picture anywhere on the pages: a new image element (or the selected image's replacement).
  async function takeImageFile(file: File, at?: { page: string; x: number; y: number }) {
    if (view === "final") return;
    if (view === "design" && !canEdit) return;
    setMessage("uploading");
    const result = await uploadImage(file);
    setMessage("error" in result ? `image.errors.${result.error}` : null);
    if ("error" in result) return;
    if (selectedElement?.type === "image" && !at) {
      updateElement(selectedElement.id, { imageId: result.id, crop: null });
      return;
    }
    if (at) setPage(at.page);
    insert("image", at ? { x: at.x, y: at.y } : undefined, result.id);
  }

  /* ---- Final report: the real PDF ---- */
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [renderFailed, setRenderFailed] = useState(false);
  async function renderFinal(sources = withSources) {
    setRendering(true);
    setRenderFailed(false);
    try {
      const result = await renderDraft(draft, sources, designDirty ? design : undefined);
      if (result.status !== "ok") throw new Error("render");
      const bytes = Uint8Array.from(atob(result.pdf), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      setPdfUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return url;
      });
    } catch {
      setRenderFailed(true);
    } finally {
      setRendering(false);
    }
  }

  /* ---- preset actions ---- */
  async function act(action: Parameters<typeof presetAction>[0], input: Omit<Parameters<typeof presetAction>[1], "kind">) {
    const result = await presetAction(action, { kind, ...input });
    if (result.status !== "ok") {
      setMessage(`presets.errors.${result.reason}`);
      return null;
    }
    setPresets(result.presets);
    setMessage(`presets.done.${action}`);
    setTimeout(() => setMessage(null), 3000);
    return result;
  }
  function pickPreset(p: PresetSummary) {
    remember();
    setEdited(null);
    onChange({ ...draft, layout: { ...draft.layout, presetId: p.id, presetVersion: p.version } });
  }
  const pinnedOld = current && draft.layout.presetId === current.id && draft.layout.presetVersion != null && draft.layout.presetVersion < current.version;

  const ctx: PageCtx = {
    mode: view === "design" ? "design" : "edit",
    draft,
    design,
    scale,
    numbered,
    view: elementView,
    selected,
    select: setSelected,
    page,
    setPage,
    updateDraft,
    updateDesign,
    updateElement,
    clients: props.clients,
    logos,
    acronymCount: props.acronymCount,
    acronyms: props.acronyms ?? [],
  };

  const btn = "border-bone/20 text-bone/75 hover:border-gold hover:text-gold-deep inline-flex min-h-9 cursor-pointer items-center border bg-white px-3 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40";

  return (
    <div className={full ? "fixed inset-0 z-[60] space-y-3 overflow-y-auto bg-[#f4f1ea] p-3" : "space-y-3"} onPaste={(e) => {
      const file = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
      const target = e.target as HTMLElement;
      if (!file || target.isContentEditable || /^(INPUT|TEXTAREA)$/.test(target.tagName)) return;
      e.preventDefault();
      void takeImageFile(file);
    }}>
      <style>{FONT_FACES + EDITOR_CSS}</style>

      {/* ---- top bar ---- */}
      <div className="border-bone/14 sticky top-0 z-40 flex flex-wrap items-center gap-2 border bg-[#faf8f2]/95 p-2 backdrop-blur">
        <div className="border-bone/20 flex overflow-hidden rounded-md border bg-white" role="tablist">
          {(["edit", "design", "final"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => {
                setView(v);
                setSelected(null);
                if (v === "final") void renderFinal();
              }}
              className={`min-h-9 px-3 text-xs ${view === v ? "bg-gold text-ink font-semibold" : "text-bone/70 hover:bg-[#fbf6e6]"}`}
            >
              {t(`views.${v}`)}
            </button>
          ))}
        </div>

        <label className="text-bone/60 flex items-center gap-1 text-xs">
          {t("design")}
          <select
            value={current?.id ?? ""}
            onChange={(e) => {
              const p = presets.find((x) => x.id === e.target.value);
              if (p) pickPreset(p);
            }}
            className="border-bone/20 min-h-9 border bg-white px-2 text-xs"
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.isDefault ? "★ " : ""}
                {p.name}
              </option>
            ))}
          </select>
          {designDirty && <span className="text-status-elevated text-[11px]">{t("presets.unsaved")}</span>}
        </label>
        {view !== "design" && (
          <button
            type="button"
            className={btn}
            onClick={() => {
              setView("design");
              setSelected(null);
            }}
          >
            {t("presets.manage")}
          </button>
        )}

        <button type="button" onClick={undo} disabled={history.past.length === 0} className={btn} title={t("undo")} aria-label={t("undo")}>
          ↶
        </button>
        <button type="button" onClick={redo} disabled={history.future.length === 0} className={btn} title={t("redo")} aria-label={t("redo")}>
          ↷
        </button>

        <label className="text-bone/60 flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={withSources}
            onChange={(e) => {
              setWithSources(e.target.checked);
              if (view === "final") void renderFinal(e.target.checked);
            }}
          />
          {t("withSources")}
        </label>

        {view !== "final" && (
          <label className="text-bone/60 flex items-center gap-1 text-xs">
            {t("zoom")}
            <select value={scale} onChange={(e) => setScale(Number(e.target.value))} className="border-bone/20 min-h-9 border bg-white px-1 text-xs">
              {[0.9, 1, 1.2, 1.4].map((z) => (
                <option key={z} value={z}>
                  {Math.round(z * 100)}%
                </option>
              ))}
            </select>
          </label>
        )}
        {view !== "final" && (
          <button type="button" onClick={() => setPanels(!panels)} className={btn} aria-pressed={!panels}>
            {t(panels ? "layout.hidePanels" : "layout.showPanels")}
          </button>
        )}
        <button type="button" onClick={() => setFull(!full)} className={btn} aria-pressed={full} title={full ? "Esc" : undefined}>
          {t(full ? "layout.exitFull" : "layout.full")}
        </button>
        {props.toolbar}

        <div className="ms-auto flex gap-2">
          <button type="button" onClick={() => setConfirmDiscard(true)} className={btn}>
            {t("discard")}
          </button>
          <button
            type="button"
            onClick={props.onSave}
            disabled={props.saving || !props.canSave}
            className="bg-gold text-ink hover:bg-gold-bright min-h-9 cursor-pointer px-4 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40"
          >
            {props.saving ? t("saving") : props.saveLabel}
          </button>
        </div>
      </div>

      {message && <p className="border-gold/40 text-gold-deep border bg-[#fbf6e6] px-3 py-1.5 text-xs">{t(message)}</p>}
      {props.notice}
      {pinnedOld && view !== "final" && (
        <p className="border-bone/20 text-bone/70 flex flex-wrap items-center gap-2 border bg-white px-3 py-1.5 text-xs">
          {t("presets.oldVersion", { version: draft.layout.presetVersion ?? 0, latest: current!.version })}
          <button type="button" className="text-gold-deep underline" onClick={() => pickPreset(current!)}>
            {t("presets.useLatest")}
          </button>
        </p>
      )}

      {confirmDiscard && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="max-w-sm space-y-3 bg-white p-5 shadow-xl">
            <p className="text-bone text-sm font-semibold">{t("discardTitle")}</p>
            <p className="text-bone/65 text-xs">{t("discardBody")}</p>
            <div className="flex justify-end gap-2">
              <button type="button" className={btn} onClick={() => setConfirmDiscard(false)} autoFocus>
                {t("keepEditing")}
              </button>
              <button
                type="button"
                className="bg-status-critical min-h-9 px-3 text-xs text-white"
                onClick={() => {
                  setConfirmDiscard(false);
                  props.onDiscard();
                }}
              >
                {t("discardConfirm")}
              </button>
            </div>
          </div>
        </div>
      )}

      {view === "final" ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button type="button" className={btn} onClick={() => void renderFinal()} disabled={rendering}>
              {rendering ? t("final.rendering") : t("final.refresh")}
            </button>
            {pdfUrl && (
              <a href={pdfUrl} download={`report-${draft.date}.pdf`} className={btn}>
                {t("final.download")}
              </a>
            )}
            <span className="text-bone/50 text-xs">{t("final.note")}</span>
          </div>
          {renderFailed && <p className="text-status-critical text-xs">{t("final.failed")}</p>}
          {pdfUrl ? (
            <iframe title={t("views.final")} src={pdfUrl} className="border-bone/20 h-[85vh] w-full border bg-white" />
          ) : (
            <p className="text-bone/50 p-6 text-sm">{t("final.rendering")}</p>
          )}
        </div>
      ) : (
        <div
          className={`grid gap-3 ${
            panels ? "lg:grid-cols-[230px_minmax(0,1fr)_270px]" : selected ? "lg:grid-cols-[minmax(0,1fr)_270px]" : ""
          }`}
        >
          {/* ---- left: insert, pages ---- */}
          <aside className={`${panels ? "" : "hidden"} space-y-3 lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:self-start lg:overflow-y-auto`}>
            <div className="border-bone/14 space-y-2 border bg-white p-3">
              <p className="text-bone/60 text-[11px] font-semibold tracking-wide uppercase">{t("insert.title")}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {(["text", "image", "table", "divider", "callout", "story", "map", "pagebreak", "page"] as const).map((type) => {
                  const designOnly = type === "page" || (type !== "story" && !EDIT_MODE_ELEMENTS.includes(type));
                  const storyOnly = type === "story";
                  const disabled =
                    (view === "edit" && designOnly) || (view === "design" && storyOnly) || (view === "design" && !canEdit);
                  return (
                    <button
                      key={type}
                      type="button"
                      disabled={disabled}
                      onClick={() => insert(type)}
                      title={disabled ? t(view === "edit" ? "insert.designOnly" : storyOnly ? "insert.editOnly" : "presets.adminOnly") : undefined}
                      className="border-bone/20 hover:border-gold min-h-8 border px-1.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      + {t(`element.types.${type}`)}
                    </button>
                  );
                })}
              </div>
              <p className="text-bone/45 text-[11px]">{t(view === "edit" ? "insert.hintEdit" : "insert.hintDesign", { page: page === "COVER" ? t("pages.COVER") : titleOf(design, page) })}</p>
            </div>

            <div className="border-bone/14 space-y-1 border bg-white p-3">
              <p className="text-bone/60 text-[11px] font-semibold tracking-wide uppercase">{t("pagesTitle")}</p>
              {view === "design" ? (
                <PagesEditor design={design} kind={kind} canEdit={canEdit} onChange={(next) => updateDesign(() => next)} onGo={setPage} />
              ) : (
                pages.map((key, i) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setPage(key);
                      document.querySelector(`[data-page="${CSS.escape(key)}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className={`block w-full truncate px-1.5 py-1 text-start text-xs ${page === key ? "bg-[#fbf6e6] font-semibold" : "hover:bg-[#fbf6e6]"}`}
                  >
                    {i + 1}. {key === "COVER" ? t("pages.COVER") : titleOf(design, key)}
                  </button>
                ))
              )}
              {view === "edit" && <p className="text-bone/45 pt-1 text-[11px]">{t("pagesInDesign")}</p>}
            </div>
          </aside>

          {/* ---- the pages ---- */}
          <div
            className="min-w-0 space-y-10 overflow-x-auto bg-[#e9e6de] px-3 pt-8 pb-10"
            onDragOver={(e) => {
              if ([...e.dataTransfer.types].includes("Files")) e.preventDefault();
            }}
            onDrop={(e) => {
              const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
              if (!file) return;
              e.preventDefault();
              const sheet = (e.target as HTMLElement).closest("[data-page]") as HTMLElement | null;
              const key = sheet?.dataset.page ?? page;
              const box = sheet?.getBoundingClientRect();
              const at = box ? { page: key, x: (e.clientX - box.left) / scale - 110, y: (e.clientY - box.top) / scale - 75 } : { page: key, x: 180, y: 300 };
              void takeImageFile(file, at);
            }}
          >
            {/* As printed: the cover, then the sections run on from each other (`flowGroups`). */}
            <CoverPage ctx={ctx} />
            {flowGroups(
              // A classic Daily prints its acronyms on the cover, not as a page.
              pages.filter((key) => key !== "COVER" && !(key === "ACRONYMS" && design.base === "classic" && !isPeriodKind(draft.kind))),
              (key) => key === "MAP" && isPeriodKind(draft.kind) && design.base !== "command",
            ).map((group, i) =>
              group.flow ? (
                <FlowRun key={group.keys.join("+")} ctx={ctx} keys={group.keys} first={i + 2} />
              ) : (
                <PageView key={group.keys[0]} ctx={ctx} pageKey={group.keys[0]} number={i + 2} />
              ),
            )}
          </div>

          {/* ---- right: the selected element, or the design ---- */}
          <aside className={`${panels || selected ? "" : "hidden"} space-y-3 lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:self-start lg:overflow-y-auto`}>
            {selectedElement && (selectedInDesign ? view === "design" : view === "edit") ? (
              <div className="border-bone/14 border bg-white p-3">
                <ElementPanel
                  element={selectedElement}
                  fixed={isFixedPage(selectedElement.page)}
                  storyCount={numbered.length}
                  onChange={(patch) => updateElement(selectedElement.id, patch)}
                  onDelete={() => deleteElement(selectedElement.id)}
                />
              </div>
            ) : view === "design" ? (
              <DesignPanel
                kind={kind}
                presets={presets}
                current={current}
                design={design}
                dirty={designDirty}
                canEdit={canEdit}
                logos={logos}
                setLogos={setLogos}
                onDiscard={() => setEdited(null)}
                onDesign={(next) => updateDesign(() => next)}
                onPick={pickPreset}
                act={act}
                onSaved={(p) => {
                  setEdited(null);
                  onChange({ ...draft, layout: { ...draft.layout, presetId: p.id, presetVersion: p.version } });
                }}
              />
            ) : (
              <div className="border-bone/14 space-y-2 border bg-white p-3 text-xs">
                <p className="text-bone/60 text-[11px] font-semibold tracking-wide uppercase">{t("tips.title")}</p>
                <ul className="text-bone/60 list-disc space-y-1 ps-4">
                  <li>{t("tips.cover")}</li>
                  <li>{t("tips.stories")}</li>
                  <li>{t("tips.images")}</li>
                  <li>{t("tips.final")}</li>
                </ul>
              </div>
            )}
            {props.checks}
          </aside>
        </div>
      )}
    </div>
  );
}

/* ---- Design mode: the gallery and the preset's settings ------------------------------ */

function DesignPanel({
  kind,
  presets,
  current,
  design,
  dirty,
  canEdit,
  logos,
  setLogos,
  onDiscard,
  onDesign,
  onPick,
  act,
  onSaved,
}: {
  kind: ReportKind;
  presets: PresetSummary[];
  current: PresetSummary | null;
  design: PresetDesign;
  dirty: boolean;
  canEdit: boolean;
  logos: { id: string; name: string; v?: number }[];
  setLogos: (fn: (logos: { id: string; name: string; v?: number }[]) => { id: string; name: string; v?: number }[]) => void;
  onDiscard: () => void;
  onDesign: (next: PresetDesign) => void;
  onPick: (p: PresetSummary) => void;
  act: (action: Parameters<typeof presetAction>[0], input: Omit<Parameters<typeof presetAction>[1], "kind">) => Promise<Awaited<ReturnType<typeof presetAction>> | null>;
  onSaved: (p: PresetSummary) => void;
}) {
  const t = useTranslations("admin.reports.editor");
  const a = useTranslations("admin.reports");
  const [name, setName] = useState("");
  const [toKind, setToKind] = useState<ReportKind>(kind);
  const [base, setBase] = useState<"default" | "classic" | "command">("default");
  const [open, setOpen] = useState<string | null>("gallery");
  const input = "border-bone/16 bg-white text-bone focus:border-gold w-full border px-2 py-1.5 text-xs outline-none";
  const small = "border-bone/20 hover:border-gold min-h-8 border bg-white px-2 text-[11px] disabled:cursor-not-allowed disabled:opacity-40";
  const group = (key: string, body: ReactNode) => (
    <div className="border-bone/14 border bg-white">
      <button type="button" onClick={() => setOpen(open === key ? null : key)} className="text-bone/70 flex w-full items-center justify-between px-3 py-2 text-[11px] font-semibold tracking-wide uppercase">
        {t(`designGroups.${key}`)} <span>{open === key ? "−" : "+"}</span>
      </button>
      {open === key && <div className="space-y-2 px-3 pb-3 text-xs">{body}</div>}
    </div>
  );

  return (
    <div className="space-y-2">
      {!canEdit && <p className="border-status-elevated/40 text-status-elevated border bg-white p-2 text-xs">{t("presets.adminOnly")}</p>}
      {canEdit && current && dirty && (
        <div className="border-gold space-y-1.5 border bg-[#fbf6e6] p-2">
          <p className="text-bone/80 text-[11px] font-semibold">{t("presets.changed", { name: current.name })}</p>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className="bg-gold text-ink min-h-8 px-2 text-[11px] font-semibold"
              onClick={async () => {
                const r = await act("save", { id: current.id, design });
                if (r && r.status === "ok" && r.preset) onSaved(r.preset);
              }}
            >
              {t("presets.update", { name: current.name })}
            </button>
            <button type="button" className={small} onClick={onDiscard}>
              {t("presets.discardChanges")}
            </button>
          </div>
          <p className="text-bone/50 text-[10px]">{t("presets.updateNote")}</p>
        </div>
      )}

      {group(
        "gallery",
        <>
          <ul className="space-y-1">
            {presets.map((p) => (
              <li key={p.id} className={`border ${current?.id === p.id ? "border-gold bg-[#fbf6e6]" : "border-bone/14"}`}>
                <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-1 px-2 pt-1.5 text-start text-xs hover:text-[#8a6d1f]">
                  <span className="flex-1 truncate font-medium">{p.name}</span>
                  {p.isDefault && <span className="bg-gold text-ink rounded px-1 text-[9px] font-semibold">★ {t("presets.default")}</span>}
                  <span className="text-bone/45 text-[10px]">v{p.version}</span>
                </button>
                <div className="flex flex-wrap items-center gap-1 px-2 pt-0.5 pb-1.5 text-[10px]">
                  {current?.id === p.id ? (
                    <span className="text-bone/55">{t("presets.inUse")}</span>
                  ) : (
                    <button type="button" className="text-gold-deep underline" onClick={() => onPick(p)}>
                      {t("presets.use")}
                    </button>
                  )}
                  {canEdit && !p.isDefault && (
                    <button type="button" className="text-gold-deep underline" onClick={() => act("setDefault", { id: p.id })}>
                      ★ {t("presets.setDefault")}
                    </button>
                  )}
                  {canEdit && presets.length > 1 && (
                    <button
                      type="button"
                      className="text-red-700 underline"
                      onClick={async () => {
                        const note = p.isDefault ? `\n\n${t("presets.deleteDefaultNote")}` : "";
                        if (!window.confirm(t("presets.confirmDelete", { name: p.name }) + note)) return;
                        const r = await act("delete", { id: p.id });
                        if (r?.status === "ok" && current?.id === p.id) {
                          const fallback = r.presets.find((x) => x.isDefault) ?? r.presets[0];
                          if (fallback) onPick(fallback);
                        }
                      }}
                    >
                      {t("presets.delete")}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {canEdit && current && (
            <div className="space-y-1.5 pt-1">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("presets.namePlaceholder")} className={input} />
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  className={small}
                  disabled={!name.trim()}
                  onClick={async () => {
                    const r = await act("saveAs", { name, design });
                    if (r && r.status === "ok" && r.preset) {
                      onSaved(r.preset);
                      setName("");
                    }
                  }}
                >
                  {t("presets.saveAs")}
                </button>
                <button
                  type="button"
                  className={small}
                  disabled={!name.trim()}
                  onClick={async () => {
                    const r = await act("rename", { id: current.id, name });
                    if (r) setName("");
                  }}
                >
                  {t("presets.rename")}
                </button>
              </div>
              <div className="flex items-center gap-1">
                <select value={toKind} onChange={(e) => setToKind(e.target.value as ReportKind)} className={`${input} w-auto`}>
                  {REPORT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(`kinds.${k}`)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={small}
                  disabled={!name.trim()}
                  onClick={async () => {
                    const r = await act("duplicate", { id: current.id, name, toKind });
                    if (r && r.status === "ok" && r.preset && toKind === kind) onPick(r.preset);
                    if (r) setName("");
                  }}
                >
                  {t("presets.duplicate")}
                </button>
              </div>
              <div className="flex items-center gap-1">
                <select value={base} onChange={(e) => setBase(e.target.value as typeof base)} className={`${input} w-auto`}>
                  <option value="default">{t("presets.fromDefault")}</option>
                  <option value="classic">{t("presets.blankClassic")}</option>
                  <option value="command">{t("presets.blankCommand")}</option>
                </select>
                <button
                  type="button"
                  className={small}
                  disabled={!name.trim()}
                  onClick={async () => {
                    const r = await act("new", { name, base });
                    if (r && r.status === "ok" && r.preset) {
                      onPick(r.preset);
                      setName("");
                    }
                  }}
                >
                  {t("presets.new")}
                </button>
              </div>
              <p className="text-bone/45 text-[11px]">{t("presets.versionNote")}</p>
            </div>
          )}
        </>,
      )}
      {canEdit &&
        group(
          "look",
          <>
            {isPeriodKind(kind) && design.base === "classic" && (
              // Saved in the design: the default design makes it the default for every period report.
              <div className="space-y-1 pb-1">
                <span className="text-bone/60 block">{t("periodLook.label")}</span>
                {PERIOD_LOOKS.map((look) => (
                  <label key={look} className="flex items-center gap-1.5 text-[11px]">
                    <input type="radio" name="period-look" checked={design.periodLook === look} onChange={() => onDesign({ ...design, periodLook: look })} />
                    {t(`periodLook.${look}`)}
                  </label>
                ))}
              </div>
            )}
            <ReportLookEditor value={design.style} onChange={(style) => onDesign({ ...design, style })} />
            <p className="text-bone/60 pt-1">{t("threatColors")}</p>
            <div className="grid grid-cols-2 gap-1.5">
              {THREAT_LEVELS.map((level) => (
                <label key={level} className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={design.threatColors[level]}
                    onChange={(e) => onDesign({ ...design, threatColors: { ...design.threatColors, [level]: e.target.value } })}
                    className="h-7 w-9"
                  />
                  {a(`threat.${level}`)}
                </label>
              ))}
              <label className="flex items-center gap-1.5">
                <input type="color" value={design.dark} onChange={(e) => onDesign({ ...design, dark: e.target.value })} className="h-7 w-9" />
                {t("dark")}
              </label>
              <label className="flex items-center gap-1.5">
                <input type="color" value={design.accent} onChange={(e) => onDesign({ ...design, accent: e.target.value })} className="h-7 w-9" />
                {t("accent")}
              </label>
            </div>
          </>,
        )}
      {canEdit &&
        group(
          "cover",
          <>
            <label className="block space-y-0.5">
              <span className="text-bone/60">{t("cover.title")}</span>
              <textarea value={design.coverTitle} rows={3} onChange={(e) => onDesign({ ...design, coverTitle: e.target.value })} className={input} />
            </label>
            <LogoLibrary design={design} onDesign={onDesign} logos={logos} setLogos={setLogos} />
            <span className="text-bone/60 block pt-1">{t("coverPhoto")}</span>
            <ImagePicker label={t("cover.replacePhoto")} onPicked={(image) => onDesign({ ...design, coverPhotoId: image.id, coverPhotoOff: false })} />
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {design.coverPhotoId && (
                <button type="button" className="text-gold-deep text-[11px] underline" onClick={() => onDesign({ ...design, coverPhotoId: null })}>
                  {t("useSettingsPhoto")}
                </button>
              )}
              {design.coverPhotoOff ? (
                <button type="button" className="text-gold-deep text-[11px] underline" onClick={() => onDesign({ ...design, coverPhotoOff: false })}>
                  {t("cover.showPhoto")}
                </button>
              ) : (
                <button type="button" className="text-[11px] text-red-700 underline" onClick={() => onDesign({ ...design, coverPhotoOff: true, coverPhotoId: null })}>
                  {t("cover.removePhoto")}
                </button>
              )}
            </div>
            <p className="text-bone/50 pt-1 text-[11px]">{t("cover.moveHint")}</p>
            {(design.logoBox || design.clientLogoBox || design.photoBox) && (
              <button
                type="button"
                className="text-gold-deep text-[11px] underline"
                onClick={() => onDesign({ ...design, logoBox: null, clientLogoBox: null, photoBox: null })}
              >
                {t("cover.resetAllPlaces")}
              </button>
            )}
          </>,
        )}
      {canEdit &&
        group(
          "contacts",
          <>
            <label className="block space-y-0.5">
              <span className="text-bone/60">{t("emergencyLine")}</span>
              <input value={design.emergency.line} onChange={(e) => onDesign({ ...design, emergency: { ...design.emergency, line: e.target.value } })} className={input} />
            </label>
            <label className="block space-y-0.5">
              <span className="text-bone/60">{t("emergencyEmail")}</span>
              <textarea value={design.emergency.email} rows={2} onChange={(e) => onDesign({ ...design, emergency: { ...design.emergency, email: e.target.value } })} className={input} />
            </label>
            <label className="block space-y-0.5">
              <span className="text-bone/60">{t("acronyms.contact")}</span>
              <textarea value={design.contactBlock} rows={5} onChange={(e) => onDesign({ ...design, contactBlock: e.target.value })} className={input} />
            </label>
          </>,
        )}
    </div>
  );
}

function PagesEditor({
  design,
  kind,
  canEdit,
  onChange,
  onGo,
}: {
  design: PresetDesign;
  kind: ReportKind;
  canEdit: boolean;
  onChange: (next: PresetDesign) => void;
  onGo: (key: string) => void;
}) {
  const t = useTranslations("admin.reports.editor");
  const list = design.pages;
  const swap = (i: number, j: number) => {
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    onChange({ ...design, pages: next });
  };
  const missing = builtInPages(kind, design.base).filter((key) => !list.some((p) => p.key === key));
  return (
    <div className="space-y-1">
      <p className="text-bone/50 px-1 text-xs">1. {t("pages.COVER")}</p>
      {list.map((p, i) => (
        <div key={p.key} className={`flex items-center gap-1 px-1 text-xs ${p.show ? "" : "opacity-50"}`}>
          <input
            type="checkbox"
            checked={p.show}
            disabled={!canEdit}
            onChange={(e) => onChange({ ...design, pages: list.map((x, k) => (k === i ? { ...x, show: e.target.checked } : x)) })}
            title={t("pageShow")}
          />
          <button type="button" className="min-w-0 flex-1 truncate text-start hover:underline" onClick={() => onGo(p.key)}>
            {titleOf(design, p.key) || t("pages.custom")}
          </button>
          {canEdit && (
            <>
              <button type="button" onClick={() => swap(i, i - 1)} aria-label={t("moveUp")} className="px-1">
                ↑
              </button>
              <button type="button" onClick={() => swap(i, i + 1)} aria-label={t("moveDown")} className="px-1">
                ↓
              </button>
              {p.key.startsWith("page:") && (
                <button
                  type="button"
                  className="px-1 text-red-700"
                  aria-label={t("removePage")}
                  onClick={() =>
                    onChange({
                      ...design,
                      pages: list.filter((x) => x.key !== p.key),
                      customPages: design.customPages.filter((c) => `page:${c.id}` !== p.key),
                      elements: design.elements.filter((e) => e.page !== p.key),
                    })
                  }
                >
                  ×
                </button>
              )}
            </>
          )}
        </div>
      ))}
      {canEdit &&
        missing.map((key) => (
          <button key={key} type="button" className="text-gold-deep block px-1 text-[11px] underline" onClick={() => onChange({ ...design, pages: [...list, { key, show: true }] })}>
            + {titleOf(design, key)}
          </button>
        ))}
      <p className="text-bone/45 px-1 pt-1 text-[11px]">{t("pagesSaved")}</p>
    </div>
  );
}

/**
 * The Harekar logo of a design: the original or one from the logo library.
 * Upload adds a logo (and uses it), Replace puts a new picture in a library
 * logo (every design using it changes), Delete takes it out of the library
 * (designs using it fall back to the original).
 */
function LogoLibrary({
  design,
  onDesign,
  logos,
  setLogos,
}: {
  design: PresetDesign;
  onDesign: (next: PresetDesign) => void;
  logos: { id: string; name: string; v?: number }[];
  setLogos: (fn: (logos: { id: string; name: string; v?: number }[]) => { id: string; name: string; v?: number }[]) => void;
}) {
  const t = useTranslations("admin.reports.editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = logos.find((l) => l.id === design.harekarLogoId) ?? null;
  const tint = design.logoColor === "original" ? "" : `${current?.v ? "&" : "?"}color=${design.logoColor}`;
  const preview = current
    ? `/api/admin/report-logos/${current.id}${current.v ? `?v=${current.v}` : ""}${tint}`
    : design.logoColor === "original"
      ? "/pdf/harekar-guarding-logo.png"
      : `/api/admin/report-logos/original?color=${design.logoColor}`;

  async function send(file: File | undefined, replaceId?: string) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      if (replaceId) form.set("id", replaceId);
      else form.set("name", file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 80));
      const result = replaceId ? await replaceReportLogo(form) : await uploadReportLogo(form);
      if (result.status !== "ok") return setError(t(`logo.errors.${result.reason}`));
      // A new number in the picture's address, so the browser shows the new picture, not its cached copy.
      if (replaceId) setLogos((list) => list.map((l) => (l.id === replaceId ? { ...l, v: (l.v ?? 0) + 1 } : l)));
      else {
        setLogos((list) => [...list, result.logo]);
        onDesign({ ...design, harekarLogoId: result.logo.id });
      }
    } catch {
      setError(t("logo.errors.failed"));
    } finally {
      setBusy(false);
    }
  }

  const fileButton = (label: string, onFile: (file: File | undefined) => void) => (
    <label className={`text-gold-deep cursor-pointer text-[11px] underline ${busy ? "pointer-events-none opacity-50" : ""}`}>
      {label}
      <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );

  return (
    <div className="space-y-1">
      <span className="text-bone/60 block">{t("harekarLogo")}</span>
      <div className="flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt="" className={`border-bone/14 h-10 w-20 border object-contain p-0.5 ${design.logoColor === "white" ? "bg-[#1c2430]" : "bg-white"}`} />
        <select
          value={design.harekarLogoId ?? ""}
          onChange={(e) => onDesign({ ...design, harekarLogoId: e.target.value || null })}
          className="border-bone/16 bg-white text-bone focus:border-gold min-w-0 flex-1 border px-2 py-1.5 text-xs outline-none"
        >
          <option value="">{t("originalLogo")}</option>
          {logos.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {fileButton(t("logo.upload"), (file) => void send(file))}
        {current && fileButton(t("logo.replace"), (file) => void send(file, current.id))}
        {current && (
          <button
            type="button"
            className="text-[11px] text-red-700 underline"
            disabled={busy}
            onClick={async () => {
              if (!window.confirm(t("logo.confirmDelete", { name: current.name }))) return;
              setBusy(true);
              try {
                await deleteReportLogo(current.id);
                setLogos((list) => list.filter((l) => l.id !== current.id));
                onDesign({ ...design, harekarLogoId: null });
              } catch {
                setError(t("logo.errors.failed"));
              } finally {
                setBusy(false);
              }
            }}
          >
            {t("logo.delete")}
          </button>
        )}
      </div>
      {/* The logo's colour: saved in the design, so the default design makes it the default. */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span className="text-bone/60 text-[11px]">{t("logo.color")}</span>
        {LOGO_COLORS.map((color) => (
          <label key={color} className="flex items-center gap-1 text-[11px]">
            <input
              type="radio"
              name="logo-color"
              checked={design.logoColor === color}
              // A white logo is meant for a dark place, so its white card goes with it (it can be put back).
              onChange={() => onDesign({ ...design, logoColor: color, logoCard: color === "white" ? false : design.logoCard || design.logoColor === "white" })}
            />
            {t(`logo.colors.${color}`)}
          </label>
        ))}
      </div>
      <label className="flex items-center gap-1 text-[11px]">
        <input type="checkbox" checked={design.logoCard} onChange={(e) => onDesign({ ...design, logoCard: e.target.checked })} />
        {t("logo.card")}
      </label>
      {design.logoColor === "white" && !design.logoCard && <p className="text-bone/50 text-[11px]">{t("logo.whiteHint")}</p>}
      {busy && <p className="text-bone/50 text-[11px]">{t("logo.working")}</p>}
      {error && <p className="text-[11px] text-red-700">{error}</p>}
    </div>
  );
}
