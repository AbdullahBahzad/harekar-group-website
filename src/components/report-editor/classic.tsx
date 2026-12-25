"use client";

import { type CSSProperties, type ReactNode } from "react";
import { eventMapLayout, type MappedEvent } from "@/lib/event-map-layout";
import { acronymColumns, acronymsUsedIn, type Acronym } from "@/lib/pdf/acronyms";
import {
  CATEGORY_COLOR,
  CATEGORY_HEADING,
  CLASSIFICATION_LABEL,
  GOVERNORATE_LABEL,
  UNCATEGORISED_COLOR,
  UNCATEGORISED_HEADING,
  categoryColor,
  locationLine,
} from "@/lib/pdf/report-labels";
import type { ReportDraft } from "@/lib/report-draft";
import type { PresetDesign } from "@/lib/report-design";

/**
 * The editor's copies of the printed report's building blocks — the Daily
 * report's bordered table (lavender heading rows, grey label column, green
 * cells), its contact block, the cover's acronym grid and the event map —
 * drawn in points × scale with the same sizes and colours as the PDF
 * (`lib/pdf/report-document.tsx`, `lib/pdf/event-map.tsx`). Client brief,
 * 24 Dec 2026: Edit, Design and the final report must look the same.
 */

const LINE = "#000000";

/** A PDF size in points → CSS pixels at the editor's zoom. */
export const pt = (scale: number, n: number) => n * scale;
/** A PDF font size → CSS pixels, with the design's text size. */
export const fpt = (scale: number, design: PresetDesign, n: number) => n * scale * (design.style.textSize / 100);

/** The Daily report's "Date:" cell: 23/12/2026. */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split("-");
  return y && m && d ? `${d}/${m}/${y}.` : day;
}

export function CTable({ scale, children }: { scale: number; children: ReactNode }) {
  const b = `${pt(scale, 0.75)}px solid ${LINE}`;
  return <div style={{ borderTop: b, borderLeft: b, borderRight: b }}>{children}</div>;
}

export function CHead({ scale, design, children }: { scale: number; design: PresetDesign; children: ReactNode }) {
  return (
    <div
      className="text-center font-bold"
      style={{
        background: design.style.colors.headingRow,
        color: design.style.colors.headingRowText,
        borderBottom: `${pt(scale, 0.75)}px solid ${LINE}`,
        padding: `${pt(scale, 3)}px 0`,
        fontSize: fpt(scale, design, 11.5),
        lineHeight: 1.2,
      }}
    >
      {children}
    </div>
  );
}

export function CRow({ scale, design, label, children, contentStyle }: { scale: number; design: PresetDesign; label: string; children: ReactNode; contentStyle?: CSSProperties }) {
  return (
    <div className="flex" style={{ borderBottom: `${pt(scale, 0.75)}px solid ${LINE}` }}>
      <div
        className="shrink-0 overflow-hidden font-bold whitespace-nowrap"
        style={{
          width: pt(scale, 38),
          background: design.style.colors.labelCell,
          borderRight: `${pt(scale, 0.75)}px solid ${LINE}`,
          padding: `${pt(scale, 4)}px 0 0 ${pt(scale, 3)}px`,
          fontSize: fpt(scale, design, 8.5),
        }}
      >
        {label}
      </div>
      <div
        className="relative min-w-0 flex-1"
        style={{ background: design.style.colors.contentCell, padding: `${pt(scale, 4)}px ${pt(scale, 6)}px ${pt(scale, 6)}px`, ...contentStyle }}
      >
        {children}
      </div>
    </div>
  );
}

/** The contact block under the stories: one line each; an @ line is the email. */
export function ContactLines({ scale, design, text }: { scale: number; design: PresetDesign; text: string }) {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    <div className="font-bold" style={{ marginTop: pt(scale, 16), fontSize: fpt(scale, design, 11), lineHeight: 1.25 }}>
      {lines.map((line, i) =>
        line.includes("@") ? (
          <div key={i}>
            Email: <span style={{ color: design.style.colors.link }}>{line.replace(/^email:\s*/i, "")}</span>
          </div>
        ) : (
          <div key={i}>{line}</div>
        ),
      )}
    </div>
  );
}

/** The acronyms a report prints: all, or only those its stories use (as `render-draft` does). */
export function acronymsFor(list: readonly Acronym[], mode: "all" | "used", draft: ReportDraft): Acronym[] {
  if (mode !== "used") return [...list];
  return acronymsUsedIn(list, [draft.summary, ...draft.items.flatMap((item) => [item.title, item.body, item.classification ?? "", item.shortSummary ?? ""])]);
}

/** The cover's acronym grid, placed as on the printed cover (24 rows fit; a longer list prints smaller). */
export function CoverAcronyms({ scale, list }: { scale: number; list: readonly Acronym[] }) {
  if (list.length === 0) return null;
  const columns = acronymColumns(list, Math.min(3, list.length));
  const rows = Math.max(0, ...columns.map((c) => c.length));
  const k = rows > 24 ? 24 / rows : 1;
  const p = (n: number) => pt(scale, n);
  return (
    <>
      <div className="absolute font-bold" style={{ left: p(32), top: p(361), fontSize: p(10) }}>
        ACRONYMS
      </div>
      <div className="absolute flex" style={{ left: p(30), top: p(380), width: p(554), border: `${p(0.75)}px solid ${LINE}` }}>
        {columns.map((column, i) => (
          <div
            key={i}
            style={{
              width: columns.length === 3 ? ["32.5%", "30.2%", "37.3%"][i] : `${100 / columns.length}%`,
              borderRight: i === columns.length - 1 ? undefined : `${p(0.75)}px solid ${LINE}`,
            }}
          >
            {column.map((entry, j) => (
              <div
                key={entry.term + j}
                className="truncate"
                style={{
                  borderBottom: j === column.length - 1 ? undefined : `${p(0.5)}px solid ${LINE}`,
                  padding: `${p(1.4 * k)}px ${p(3)}px`,
                  fontSize: p(7.2 * k),
                  lineHeight: 1.2,
                }}
              >
                <b>{entry.term}</b>
                <span style={{ color: "#404040" }}> - {entry.definition}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * The printed event map: the same zoom, shapes, labels, pins, key and list
 * as `EventMap` in the PDF (both use `eventMapLayout`).
 */
export function EventMapHtml({
  scale,
  events,
  width,
  fills,
  font,
}: {
  scale: number;
  events: MappedEvent[];
  width: number;
  fills?: Partial<Record<string, string>>;
  font?: string;
}) {
  const layout = eventMapLayout(events, width);
  if (!layout) return null;
  const { mapW, mapH, border, shapes, labels, pins, listed, categoriesShown, approximate, showDates } = layout;
  const p = (n: number) => pt(scale, n);
  const PIN = 13;
  const cols = showDates ? ["7%", "13%", "45%", "22%", "13%"] : ["7%", "58%", "22%", "13%"];
  return (
    <div style={{ fontFamily: font }}>
      <div className="relative overflow-hidden" style={{ width: p(mapW), height: p(mapH), border: `${p(0.75)}px solid #b9b2a3` }}>
        <svg viewBox={`0 0 ${mapW} ${mapH}`} width={p(mapW)} height={p(mapH)} className="absolute inset-0">
          <rect x={0} y={0} width={mapW} height={mapH} fill="#e8ecee" />
          <polygon points={border} fill="#f8f5ee" stroke="#6f675a" strokeWidth={1} />
          {shapes.map((shape, i) => (
            <polygon key={`${shape.key}-${i}`} points={shape.points} fill={fills?.[shape.key] ?? "none"} stroke="#c7bda8" strokeWidth={0.6} />
          ))}
        </svg>
        {labels.map((label) => (
          <span
            key={label.key}
            className="absolute whitespace-nowrap uppercase"
            style={{ left: p(label.x - 20), top: p(label.y + 9), fontSize: p(6.5), color: "#8f877a", letterSpacing: p(0.6), lineHeight: 1 }}
          >
            {GOVERNORATE_LABEL[label.key]}
          </span>
        ))}
        {pins.map(({ event, x, y }, i) => {
          const color = categoryColor(event.item.category);
          return (
            <span
              key={`${event.number}-${i}`}
              className="absolute flex items-center justify-center rounded-full font-bold"
              style={{
                left: p(x - PIN / 2),
                top: p(y - PIN / 2),
                width: p(PIN),
                height: p(PIN),
                border: `${p(1.2)}px solid ${color}`,
                background: event.pin.approximate ? "#ffffff" : color,
                color: event.pin.approximate ? color : "#ffffff",
                fontSize: p(6.5),
                lineHeight: 1,
              }}
            >
              {event.number}
            </span>
          );
        })}
      </div>
      <div className="flex flex-wrap" style={{ gap: p(10), marginTop: p(6), marginBottom: p(8) }}>
        {categoriesShown.map((category) => (
          <span key={category ?? "none"} className="flex items-center" style={{ gap: p(3), fontSize: p(7), color: "#555" }}>
            <span className="inline-block rounded-full" style={{ width: p(7), height: p(7), background: category ? CATEGORY_COLOR[category] : UNCATEGORISED_COLOR }} />
            {category ? CATEGORY_HEADING[category] : UNCATEGORISED_HEADING}
          </span>
        ))}
      </div>
      {approximate && (
        <div style={{ fontSize: p(7), color: "#777", marginBottom: p(6) }}>Hollow pins mark events located only to their governorate; they are drawn at its centre.</div>
      )}
      <div className="flex font-bold uppercase" style={{ borderBottom: `${p(1)}px solid #1a1712`, paddingBottom: p(2), marginBottom: p(1), fontSize: p(7), color: "#555" }}>
        {(showDates ? ["No.", "Date", "Event", "Location", "Type"] : ["No.", "Event", "Location", "Type"]).map((h, i) => (
          <span key={h} style={{ width: cols[i] }}>
            {h}
          </span>
        ))}
      </div>
      {listed.map((event) => {
        const cells = [
          String(event.number),
          ...(showDates ? [event.dateLabel ?? ""] : []),
          event.item.title,
          locationLine(event.item) || "—",
          event.item.classification ? CLASSIFICATION_LABEL[event.item.classification] : "—",
        ];
        return (
          <div key={event.number} className="flex" style={{ borderBottom: `${p(0.5)}px solid #ddd`, padding: `${p(2.5)}px 0`, fontSize: p(7.5), lineHeight: 1.2 }}>
            {cells.map((c, i) => (
              <span key={i} style={{ width: cols[i], fontWeight: i === 0 ? 700 : undefined, color: i >= cells.length - 2 ? "#444" : undefined }}>
                {c}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}
