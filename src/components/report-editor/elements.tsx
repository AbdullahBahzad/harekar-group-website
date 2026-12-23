"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslations } from "next-intl";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { sanitizeRich } from "@/lib/rich-text";
import { mapGeometry } from "@/lib/report-map-geometry";
import { GOVERNORATES, type GovernorateKey, type ThreatLevel } from "@/lib/report-shape";
import type { NumberedEvent } from "@/lib/report-order";
import {
  CALLOUT_TONES,
  DIVIDER_COLORS,
  PAGE_H,
  PAGE_W,
  type ImageCrop,
  type ReportElement,
} from "@/lib/report-design";
import { uploadReportImage } from "@/app/[locale]/admin/sources/editor-actions";

/**
 * The report editor's added elements, drawn as HTML in points (×scale):
 * on a fixed page (cover, added pages) by position, dragged and resized with
 * the pointer; on a flowing page in the flow, at their anchor. Also the
 * side panel that edits the selected one, and picture upload.
 */

export const imageUrl = (id: string) => `/api/admin/report-images/${id}`;

export const TONE_COLORS: Record<string, { bg: string; bar: string }> = {
  gold: { bg: "#fbf6e6", bar: "#c9a24a" },
  blue: { bg: "#eaf1fb", bar: "#1f5080" },
  red: { bg: "#fdecea", bar: "#b3261e" },
  grey: { bg: "#f2f2f2", bar: "#6b6b6b" },
};

export type ElementView = {
  events: NumberedEvent[];
  risk: Partial<Record<GovernorateKey, ThreatLevel>>;
  threatColors: Record<ThreatLevel, string>;
  accent: string;
};

/** What an element looks like, filling its box. */
export function ElementBody({ element, view }: { element: ReportElement; view: ElementView }) {
  const t = useTranslations("admin.reports.editor");
  switch (element.type) {
    case "text":
      return <div className="re-rich h-full w-full overflow-hidden" dangerouslySetInnerHTML={{ __html: sanitizeRich(element.html) }} />;
    case "callout": {
      const tone = TONE_COLORS[element.tone] ?? TONE_COLORS.gold;
      return (
        <div
          className="re-rich h-full w-full overflow-hidden"
          style={{ background: tone.bg, borderLeft: `3pt solid ${tone.bar}`, padding: "6pt 8pt" }}
          dangerouslySetInnerHTML={{ __html: sanitizeRich(element.html) }}
        />
      );
    }
    case "image":
      return (
        <figure className="m-0 flex h-full w-full flex-col">
          <div className="relative min-h-0 flex-1 overflow-hidden bg-[#f4f1ea]">
            {element.imageId ? (
              <CroppedImage id={element.imageId} crop={element.crop} fit={element.fit} alt={element.alt} />
            ) : (
              <div className="flex h-full items-center justify-center text-[11px] text-black/45">{t("element.noImage")}</div>
            )}
          </div>
          {element.caption && <figcaption className="pt-[2pt] text-center text-[0.8em] italic text-black/70">{element.caption}</figcaption>}
        </figure>
      );
    case "table":
      return (
        <table className="w-full border-collapse text-[0.85em]">
          <tbody>
            {element.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => {
                  const head = element.header && r === 0;
                  const Cell = head ? "th" : "td";
                  return (
                    <Cell
                      key={c}
                      className="border border-black/30 px-[4pt] py-[2pt] text-start align-top"
                      style={head ? { background: view.accent, color: "#fff", fontWeight: 700 } : undefined}
                    >
                      {cell}
                    </Cell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "divider":
      return (
        <div className="flex h-full w-full items-center">
          <div className="w-full" style={{ borderTop: `1.5pt solid ${element.color === "black" ? "#000" : "#c9a24a"}` }} />
        </div>
      );
    case "map":
      return <MiniMap element={element} view={view} />;
    case "pagebreak":
      return (
        <div className="flex h-full w-full items-center gap-2 text-[10px] tracking-wider text-black/45 uppercase">
          <div className="flex-1 border-t border-dashed border-black/40" />
          {t("element.types.pagebreak")}
          <div className="flex-1 border-t border-dashed border-black/40" />
        </div>
      );
  }
}

function CroppedImage({ id, crop, fit, alt }: { id: string; crop: ImageCrop | null; fit: "contain" | "cover"; alt: string }) {
  const c = crop ?? { x: 0, y: 0, w: 1, h: 1 };
  if (c.w >= 1 && c.h >= 1) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl(id)} alt={alt} className="h-full w-full" style={{ objectFit: fit }} draggable={false} />;
  }
  // A crop: the picture scaled so the kept part fills the box.
  return (
    <div className="absolute inset-0 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl(id)}
        alt={alt}
        draggable={false}
        className="absolute max-w-none"
        style={{ width: `${100 / c.w}%`, height: `${100 / c.h}%`, left: `${(-c.x / c.w) * 100}%`, top: `${(-c.y / c.h) * 100}%`, objectFit: "fill" }}
      />
    </div>
  );
}

export function MiniMap({ element, view }: { element: Pick<ReportElement, "mapKind" | "governorate">; view: ElementView }) {
  const focus = element.mapKind === "governorate" && element.governorate ? element.governorate : "iraq";
  const g = mapGeometry({ width: 300, height: 260, focus, events: view.events, risk: view.risk, threatColors: view.threatColors });
  return (
    <svg viewBox={`0 0 ${g.width} ${g.height}`} className="h-full w-full" preserveAspectRatio="xMidYMid meet">
      {g.polygons.map((p) => (
        <polygon key={p.key} points={p.points} fill={p.fill} stroke={p.stroke} strokeWidth={p.strokeWidth} />
      ))}
      <polygon points={g.border} fill="none" stroke="#3d3a1e" strokeWidth={1} />
      {g.pins.map((pin, i) => (
        <g key={i}>
          <circle cx={pin.x} cy={pin.y} r={6} fill="#b3261e" stroke="#fff" strokeWidth={1} />
          <text x={pin.x} y={pin.y + 2.6} fontSize={7} textAnchor="middle" fill="#fff" fontWeight={700}>
            {pin.number}
          </text>
        </g>
      ))}
    </svg>
  );
}

/* ---- on a fixed page: placed, dragged, resized -------------------------------------- */

export function AbsoluteElement({
  element,
  scale,
  view,
  selected,
  editable,
  onSelect,
  onChange,
}: {
  element: ReportElement;
  scale: number;
  view: ElementView;
  selected: boolean;
  /** False: a design element seen in Edit mode, or a report element seen in Design mode. */
  editable: boolean;
  onSelect: () => void;
  onChange: (patch: Partial<ReportElement>) => void;
}) {
  const t = useTranslations("admin.reports.editor");
  const start = useRef<{ px: number; py: number; x: number; y: number; w: number; h: number; mode: "move" | "size" } | null>(null);
  const [live, setLive] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const box = live ?? element;

  function down(event: ReactPointerEvent, mode: "move" | "size") {
    if (!editable) return;
    event.stopPropagation();
    onSelect();
    if (element.locked) return;
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    start.current = { px: event.clientX, py: event.clientY, x: element.x, y: element.y, w: element.w, h: element.h, mode };
  }
  function move(event: ReactPointerEvent) {
    const s = start.current;
    if (!s) return;
    const dx = (event.clientX - s.px) / scale;
    const dy = (event.clientY - s.py) / scale;
    if (s.mode === "move") {
      setLive({ x: clamp(s.x + dx, 0, PAGE_W - s.w), y: clamp(s.y + dy, 0, PAGE_H - s.h), w: s.w, h: s.h });
    } else {
      setLive({ x: s.x, y: s.y, w: clamp(s.w + dx, 12, PAGE_W - s.x), h: clamp(s.h + dy, 4, PAGE_H - s.y) });
    }
  }
  function up() {
    if (start.current && live) onChange({ x: Math.round(live.x), y: Math.round(live.y), w: Math.round(live.w), h: Math.round(live.h) });
    start.current = null;
    setLive(null);
  }

  return (
    <div
      data-element={element.id}
      onPointerDown={(e) => down(e, "move")}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      className={`absolute ${editable ? (element.locked ? "cursor-default" : "cursor-move") : "pointer-events-none opacity-60"} ${
        selected ? "outline-2 outline-offset-1 outline-[#c9a24a] outline-solid" : editable ? "hover:outline-1 hover:outline-dashed hover:outline-[#c9a24a]" : ""
      }`}
      style={{ left: box.x * scale, top: box.y * scale, width: box.w * scale, height: box.h * scale, zIndex: 10 + element.z, touchAction: "none" }}
      title={element.locked ? t("element.lockedHint") : undefined}
    >
      <ElementBody element={element} view={view} />
      {selected && editable && !element.locked && (
        <span
          onPointerDown={(e) => down(e, "size")}
          onPointerMove={move}
          onPointerUp={up}
          className="absolute -right-1.5 -bottom-1.5 h-3 w-3 cursor-nwse-resize border border-white bg-[#c9a24a]"
          aria-label={t("element.resize")}
        />
      )}
      {element.locked && editable && <span className="absolute -top-2 -right-2 rounded bg-white px-0.5 text-[10px] shadow">🔒</span>}
    </div>
  );
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/* ---- in a flowing page: at its anchor ------------------------------------------------- */

export function FlowElement({
  element,
  view,
  scale,
  selected,
  editable,
  onSelect,
}: {
  element: ReportElement;
  view: ElementView;
  scale: number;
  selected: boolean;
  editable: boolean;
  onSelect: () => void;
}) {
  const justify = element.align === "left" ? "flex-start" : element.align === "right" ? "flex-end" : "center";
  const height = element.type === "image" || element.type === "map" ? element.h * scale : undefined;
  return (
    <div className="my-[6pt] flex" style={{ justifyContent: justify }}>
      <div
        data-element={element.id}
        onPointerDown={(e) => {
          if (!editable) return;
          e.stopPropagation();
          onSelect();
        }}
        className={`${editable ? "cursor-pointer" : "pointer-events-none opacity-60"} ${
          selected ? "outline-2 outline-offset-1 outline-[#c9a24a] outline-solid" : editable ? "hover:outline-1 hover:outline-dashed hover:outline-[#c9a24a]" : ""
        }`}
        style={{ width: `${element.width}%`, height }}
      >
        <ElementBody element={element} view={view} />
      </div>
    </div>
  );
}

/* ---- picture upload ------------------------------------------------------------------- */

/** Uploads a picture; resolves to its id, or null with the reason shown by the caller. */
export async function uploadImage(file: File): Promise<{ id: string; width: number; height: number } | { error: "type" | "size" | "failed" }> {
  const form = new FormData();
  form.set("file", file);
  try {
    const result = await uploadReportImage(form);
    return result.status === "ok" ? { id: result.id, width: result.width, height: result.height } : { error: result.reason };
  } catch {
    return { error: "failed" };
  }
}

export function ImagePicker({
  onPicked,
  label,
  compact = false,
}: {
  onPicked: (image: { id: string; width: number; height: number }) => void;
  label: string;
  compact?: boolean;
}) {
  const t = useTranslations("admin.reports.editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  async function take(file: File | undefined | null) {
    if (!file) return;
    setBusy(true);
    setError(null);
    const result = await uploadImage(file);
    setBusy(false);
    if ("error" in result) setError(t(`image.errors.${result.error}`));
    else onPicked(result);
  }
  return (
    <div>
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void take(e.dataTransfer.files[0]);
        }}
        className={`flex cursor-pointer items-center justify-center border border-dashed text-center text-xs transition-colors ${
          compact ? "min-h-9 px-2" : "min-h-16 px-3 py-2"
        } ${over ? "border-gold bg-[#fbf6e6]" : "border-bone/30 hover:border-gold"}`}
      >
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="sr-only"
          onChange={(e) => {
            void take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {busy ? t("image.uploading") : label}
      </label>
      {!compact && <p className="text-bone/45 mt-1 text-[11px]">{t("image.hint")}</p>}
      {error && <p className="text-status-critical mt-1 text-[11px]">{error}</p>}
    </div>
  );
}

/* ---- the selected element's settings ----------------------------------------------- */

const input = "border-bone/16 bg-white text-bone focus:border-gold w-full border px-2 py-1.5 text-xs outline-none";

export function ElementPanel({
  element,
  fixed,
  storyCount,
  onChange,
  onDelete,
}: {
  element: ReportElement;
  /** On a fixed page (position and size) or a flowing one (anchor, width). */
  fixed: boolean;
  storyCount: number;
  onChange: (patch: Partial<ReportElement>) => void;
  onDelete: () => void;
}) {
  const t = useTranslations("admin.reports.editor");
  const a = useTranslations("admin.reports");
  const crop = element.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const setCrop = (patch: Partial<{ left: number; top: number; right: number; bottom: number }>) => {
    const left = patch.left ?? crop.x;
    const top = patch.top ?? crop.y;
    const right = patch.right ?? 1 - crop.x - crop.w;
    const bottom = patch.bottom ?? 1 - crop.y - crop.h;
    const w = Math.max(0.05, 1 - left - right);
    const h = Math.max(0.05, 1 - top - bottom);
    onChange({ crop: left === 0 && top === 0 && w >= 1 && h >= 1 ? null : { x: left, y: top, w, h } });
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center gap-2">
        <strong className="text-bone text-sm">{t(`element.types.${element.type}`)}</strong>
        <label className="ms-auto flex items-center gap-1">
          <input type="checkbox" checked={element.locked} onChange={(e) => onChange({ locked: e.target.checked })} />
          {t("element.lock")}
        </label>
      </div>

      {(element.type === "text" || element.type === "callout") && (
        <RichTextEditor value={element.html} onChange={(html) => onChange({ html })} minRows={3} ariaLabel={t(`element.types.${element.type}`)} />
      )}
      {element.type === "callout" && (
        <Row label={t("element.tone")}>
          <select value={element.tone} onChange={(e) => onChange({ tone: e.target.value as ReportElement["tone"] })} className={input}>
            {CALLOUT_TONES.map((tone) => (
              <option key={tone} value={tone}>
                {t(`element.tones.${tone}`)}
              </option>
            ))}
          </select>
        </Row>
      )}
      {element.type === "divider" && (
        <Row label={t("element.color")}>
          <select value={element.color} onChange={(e) => onChange({ color: e.target.value as ReportElement["color"] })} className={input}>
            {DIVIDER_COLORS.map((c) => (
              <option key={c} value={c}>
                {t(`element.colors.${c}`)}
              </option>
            ))}
          </select>
        </Row>
      )}
      {element.type === "image" && (
        <div className="space-y-2">
          <ImagePicker
            label={element.imageId ? t("image.replace") : t("image.upload")}
            onPicked={(image) => {
              const ratio = image.height / Math.max(1, image.width);
              onChange({ imageId: image.id, crop: null, h: Math.round(Math.min(PAGE_H - element.y, element.w * ratio)) });
            }}
          />
          <Row label={t("image.fit")}>
            <select value={element.fit} onChange={(e) => onChange({ fit: e.target.value as "contain" | "cover" })} className={input}>
              <option value="contain">{t("image.fitContain")}</option>
              <option value="cover">{t("image.fitCover")}</option>
            </select>
          </Row>
          <fieldset className="border-bone/12 space-y-1 border p-2">
            <legend className="text-bone/60 px-1">{t("image.crop")}</legend>
            {(["left", "top", "right", "bottom"] as const).map((side) => {
              const value = side === "left" ? crop.x : side === "top" ? crop.y : side === "right" ? 1 - crop.x - crop.w : 1 - crop.y - crop.h;
              return (
                <label key={side} className="flex items-center gap-2">
                  <span className="w-14">{t(`image.sides.${side}`)}</span>
                  <input
                    type="range"
                    min={0}
                    max={45}
                    value={Math.round(value * 100)}
                    onChange={(e) => setCrop({ [side]: Number(e.target.value) / 100 })}
                    className="flex-1"
                  />
                  <span className="w-8 text-end tabular-nums">{Math.round(value * 100)}%</span>
                </label>
              );
            })}
          </fieldset>
          <Row label={t("image.caption")}>
            <input value={element.caption} onChange={(e) => onChange({ caption: e.target.value })} className={input} />
          </Row>
          <Row label={t("image.alt")}>
            <input value={element.alt} onChange={(e) => onChange({ alt: e.target.value })} className={input} />
          </Row>
        </div>
      )}
      {element.type === "table" && <TableEditor element={element} onChange={onChange} />}
      {element.type === "map" && (
        <div className="space-y-2">
          <Row label={t("element.mapKind")}>
            <select value={element.mapKind} onChange={(e) => onChange({ mapKind: e.target.value as "event" | "governorate" })} className={input}>
              <option value="event">{t("element.mapEvent")}</option>
              <option value="governorate">{t("element.mapGovernorate")}</option>
            </select>
          </Row>
          {element.mapKind === "governorate" && (
            <Row label={t("element.governorate")}>
              <select
                value={element.governorate ?? ""}
                onChange={(e) => onChange({ governorate: (e.target.value || null) as GovernorateKey | null })}
                className={input}
              >
                <option value="">—</option>
                {GOVERNORATES.map((g) => (
                  <option key={g.key} value={g.key}>
                    {a(`governorateNames.${g.key}`)}
                  </option>
                ))}
              </select>
            </Row>
          )}
        </div>
      )}

      {fixed ? (
        <div className="grid grid-cols-4 gap-1.5">
          {(["x", "y", "w", "h"] as const).map((k) => (
            <label key={k} className="space-y-0.5">
              <span className="text-bone/55 uppercase">{k}</span>
              <input
                type="number"
                value={Math.round(element[k])}
                disabled={element.locked}
                onChange={(e) => onChange({ [k]: Number(e.target.value) || 0 })}
                className={input}
              />
            </label>
          ))}
          <label className="col-span-4 flex items-center gap-2">
            <span className="text-bone/55">{t("element.layer")}</span>
            <button type="button" className="border-bone/20 border px-2 py-0.5" onClick={() => onChange({ z: Math.max(0, element.z - 1) })}>
              {t("element.back")}
            </button>
            <button type="button" className="border-bone/20 border px-2 py-0.5" onClick={() => onChange({ z: Math.min(99, element.z + 1) })}>
              {t("element.forward")}
            </button>
          </label>
        </div>
      ) : (
        element.type !== "pagebreak" && (
          <div className="space-y-2">
            <Row label={t("element.anchor")}>
              <select value={element.anchor} onChange={(e) => onChange({ anchor: e.target.value })} className={input}>
                <option value="start">{t("element.anchorStart")}</option>
                {Array.from({ length: storyCount }, (_, i) => (
                  <option key={i} value={`story:${i + 1}`}>
                    {t("element.anchorStory", { n: i + 1 })}
                  </option>
                ))}
                <option value="end">{t("element.anchorEnd")}</option>
              </select>
            </Row>
            <Row label={t("element.width", { n: element.width })}>
              <input type="range" min={10} max={100} value={element.width} onChange={(e) => onChange({ width: Number(e.target.value) })} className="w-full" />
            </Row>
            {(element.type === "image" || element.type === "map") && (
              <Row label={t("element.height")}>
                <input type="number" value={element.h} onChange={(e) => onChange({ h: Math.max(20, Number(e.target.value) || 20) })} className={input} />
              </Row>
            )}
            <Row label={t("element.align")}>
              <select value={element.align} onChange={(e) => onChange({ align: e.target.value as ReportElement["align"] })} className={input}>
                <option value="left">{t("element.alignLeft")}</option>
                <option value="center">{t("element.alignCenter")}</option>
                <option value="right">{t("element.alignRight")}</option>
              </select>
            </Row>
          </div>
        )
      )}
      {!fixed && element.type === "pagebreak" && (
        <Row label={t("element.anchor")}>
          <select value={element.anchor} onChange={(e) => onChange({ anchor: e.target.value })} className={input}>
            <option value="start">{t("element.anchorStart")}</option>
            {Array.from({ length: storyCount }, (_, i) => (
              <option key={i} value={`story:${i + 1}`}>
                {t("element.anchorStory", { n: i + 1 })}
              </option>
            ))}
            <option value="end">{t("element.anchorEnd")}</option>
          </select>
        </Row>
      )}

      <button type="button" onClick={onDelete} className="text-status-critical border-status-critical/40 w-full border px-3 py-1.5 hover:bg-red-50">
        {t("element.delete")}
      </button>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-0.5">
      <span className="text-bone/55 block">{label}</span>
      {children}
    </label>
  );
}

function TableEditor({ element, onChange }: { element: ReportElement; onChange: (patch: Partial<ReportElement>) => void }) {
  const t = useTranslations("admin.reports.editor");
  const rows = element.rows.length ? element.rows : [[""]];
  const cols = Math.max(...rows.map((r) => r.length));
  const set = (r: number, c: number, value: string) => onChange({ rows: rows.map((row, i) => (i === r ? row.map((cell, j) => (j === c ? value : cell)) : row)) });
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="border-collapse">
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {Array.from({ length: cols }, (_, c) => (
                  <td key={c} className="p-0.5">
                    <input
                      value={row[c] ?? ""}
                      onChange={(e) => set(r, c, e.target.value)}
                      className={`${input} min-w-16 ${element.header && r === 0 ? "font-semibold" : ""}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-1">
        {[
          ["addRow", () => rows.length < 40 && onChange({ rows: [...rows, Array.from({ length: cols }, () => "")] })],
          ["removeRow", () => rows.length > 1 && onChange({ rows: rows.slice(0, -1) })],
          ["addColumn", () => cols < 8 && onChange({ rows: rows.map((row) => [...row, ""]) })],
          ["removeColumn", () => cols > 1 && onChange({ rows: rows.map((row) => row.slice(0, cols - 1)) })],
        ].map(([key, fn]) => (
          <button key={key as string} type="button" onClick={fn as () => void} className="border-bone/20 hover:border-gold border px-2 py-1">
            {t(`table.${key as string}`)}
          </button>
        ))}
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={element.header} onChange={(e) => onChange({ header: e.target.checked })} />
          {t("table.header")}
        </label>
      </div>
    </div>
  );
}
