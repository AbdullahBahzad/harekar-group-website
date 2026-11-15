"use client";

import { useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import type { LeafletArea, LeafletPin } from "@/components/IraqLeafletMap";
import { IRAQ_BOUNDS, iraqBorder } from "@/data/iraq";
import { governorateShapes } from "@/data/iraq-governorates";
import { placePin, placesOf } from "@/lib/report-geo";
import {
  EVENT_CLASSIFICATIONS,
  EVENT_SEVERITIES,
  GOVERNORATES,
  REGIONS,
  REPORT_CATEGORIES,
  type EventClassification,
  type EventPlace,
  type GovernorateKey,
  type ManualField,
  type Region,
  type ReportNewsItem,
} from "@/lib/report-shape";

// Leaflet touches `window` at import time.
const IraqLeafletMap = dynamic(() => import("@/components/IraqLeafletMap"), { ssr: false });

/**
 * The news filters and tags Harekar's IT section specified, shared by the
 * three places that list news: the Sources fetch panel, the admin History and
 * the client's report archive. Same five filters (scope, category, event
 * type, governorate, severity), same dates, same tactical-areas map, same tag
 * colours everywhere.
 *
 * Labels come from the `reportVocab` namespace, which both the console and
 * the portal load.
 */

export type NewsFilterState = {
  scope: Region | "";
  category: string;
  types: EventClassification[];
  governorates: GovernorateKey[];
  severity: string;
  from: string;
  to: string;
};

export const NO_NEWS_FILTERS: NewsFilterState = {
  scope: "",
  category: "",
  types: [],
  governorates: [],
  severity: "",
  from: "",
  to: "",
};

/** The facts about one news item the filters look at. */
export type Filterable = {
  scope: Region | null | undefined;
  category: string | null | undefined;
  classification: string | null | undefined;
  severity: string | null | undefined;
  places: EventPlace[];
  /** `YYYY-MM-DD`, or null when unknown (unknown dates always pass). */
  date: string | null;
};

export function filterableOf(item: ReportNewsItem, date: string | null): Filterable {
  return {
    scope: item.region,
    category: item.category,
    classification: item.classification,
    severity: item.severity,
    places: placesOf(item),
    date,
  };
}

/** Whether one item passes every filter that is set. */
export function newsMatches(f: NewsFilterState, item: Filterable): boolean {
  if (f.scope && item.scope !== f.scope) return false;
  if (f.category && item.category !== f.category) return false;
  if (f.types.length > 0 && !(item.classification && f.types.includes(item.classification as EventClassification))) {
    return false;
  }
  if (
    f.governorates.length > 0 &&
    !item.places.some((p) => p.governorate && f.governorates.includes(p.governorate))
  ) {
    return false;
  }
  if (f.severity && item.severity !== f.severity) return false;
  if (item.date) {
    if (f.from && item.date < f.from) return false;
    if (f.to && item.date > f.to) return false;
  }
  return true;
}

export const filtersActive = (f: NewsFilterState) => JSON.stringify(f) !== JSON.stringify(NO_NEWS_FILTERS);

/* ---- tags ----------------------------------------------------------------- */

/** Tag colours from the client's design. */
export const TAG = {
  scope: "bg-[#efe6d2] text-[#6b5a2e]",
  category: "bg-[#dfe9f7] text-[#2b5a8f]",
  type: "bg-[#f7dede] text-[#9b2c2c]",
  governorate: "bg-[#dcefe3] text-[#2f6b45]",
  severity: "bg-[#e8e8e8] text-[#444444]",
};

export function Tag({ tone, manual = false, children }: { tone: string; manual?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${tone}`}>
      {children}
      {/* A small dot marks a detail entered by hand. */}
      {manual && <span aria-hidden className="size-1.5 rounded-full bg-[#d9a441]" />}
    </span>
  );
}

/** The five tags for one item; details entered by hand carry a dot. */
export function NewsTags({
  scope,
  category,
  classification,
  governorates,
  severity,
  manual = [],
}: {
  scope?: Region | null;
  category?: string | null;
  classification?: string | null;
  governorates: (GovernorateKey | null)[];
  severity?: string | null;
  manual?: ManualField[];
}) {
  const v = useTranslations("reportVocab");
  const m = (field: ManualField) => manual.includes(field);
  return (
    <>
      {scope && (
        <Tag tone={TAG.scope} manual={m("region")}>
          {v(`regions.${scope}`)}
        </Tag>
      )}
      {category && (
        <Tag tone={TAG.category} manual={m("category")}>
          {v(`categories.${category}`)}
        </Tag>
      )}
      {classification && (
        <Tag tone={TAG.type} manual={m("classification")}>
          {v(`classifications.${classification}`)}
        </Tag>
      )}
      {[...new Set(governorates.filter(Boolean))].map((g) => (
        <Tag key={g} tone={TAG.governorate} manual={m("governorate")}>
          {v(`governorates.${g}`)}
        </Tag>
      ))}
      {severity && (
        <Tag tone={TAG.severity} manual={m("severity")}>
          {v(`severities.${severity}`)}
        </Tag>
      )}
    </>
  );
}

export function PinIcon({ muted = false }: { muted?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" className={`size-3.5 shrink-0 ${muted ? "text-bone/30" : "text-status-critical"}`} aria-hidden>
      <path d="M8 1.5a4.5 4.5 0 0 0-4.5 4.5c0 3.4 4.5 8.5 4.5 8.5s4.5-5.1 4.5-8.5A4.5 4.5 0 0 0 8 1.5Zm0 6.2a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4Z" fill="currentColor" />
    </svg>
  );
}

/** Each place on its own line — "Ramadi  Lat 33.4258 Long 43.2994" — or "No location". */
export function PlaceLines({ places }: { places: EventPlace[] }) {
  const v = useTranslations("reportVocab");
  if (places.length === 0) {
    return (
      <p className="text-bone/45 flex items-center gap-1.5 text-[11px]">
        <PinIcon muted />
        {v("newsFilters.noLocation")}
      </p>
    );
  }
  return (
    <>
      {places.map((place, i) => {
        const pin = placePin(place);
        return (
          <p key={i} className="flex flex-wrap items-center gap-x-1.5 text-[11px]">
            <PinIcon />
            <span className="text-bone font-medium">
              {place.area ?? (place.governorate ? v(`governorates.${place.governorate}`) : "")}
            </span>
            {pin && (
              <span dir="ltr" className="text-bone/55 tabular-nums">
                Lat {pin.lat.toFixed(4)} Long {pin.lng.toFixed(4)}
              </span>
            )}
          </p>
        );
      })}
    </>
  );
}

/** A small static map of Iraq with the pins — cheap enough for every box. */
export function MiniMap({ places }: { places: EventPlace[] }) {
  const W = 92;
  const H = 82;
  const k = Math.cos((33 * Math.PI) / 180);
  const spanX = (IRAQ_BOUNDS.maxLon - IRAQ_BOUNDS.minLon) * k;
  const spanY = IRAQ_BOUNDS.maxLat - IRAQ_BOUNDS.minLat;
  const scale = Math.min(W / spanX, H / spanY);
  const ox = (W - spanX * scale) / 2;
  const oy = (H - spanY * scale) / 2;
  const project = (lng: number, lat: number) => ({
    x: ox + (lng - IRAQ_BOUNDS.minLon) * k * scale,
    y: oy + (IRAQ_BOUNDS.maxLat - lat) * scale,
  });
  const outline = iraqBorder
    .map(([lng, lat]) => {
      const { x, y } = project(lng, lat);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const pins = places.map(placePin).filter((pin): pin is NonNullable<ReturnType<typeof placePin>> => Boolean(pin));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="border-bone/12 hidden h-[82px] w-[92px] shrink-0 rounded-md border bg-[#eef1ec] sm:block" aria-hidden>
      <polygon points={outline} fill="#f8f5ee" stroke="#b9ae97" strokeWidth={0.8} />
      {pins.map((pin, i) => {
        const { x, y } = project(pin.lng, pin.lat);
        return <circle key={i} cx={x} cy={y} r={3.2} fill="#c0392b" stroke="#ffffff" strokeWidth={1.2} />;
      })}
    </svg>
  );
}

/* ---- the filter bar --------------------------------------------------------- */

const control =
  "border-bone/16 bg-white text-bone focus:border-gold min-h-10 w-full cursor-pointer rounded-lg border px-2.5 text-xs outline-none";

function Filter({ number, label, children }: { number?: number; label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-bone/60 mb-1 flex items-center gap-1.5 text-[11px]">
        {label}
        {number && (
          <span className="bg-gold text-ink flex size-4 items-center justify-center rounded-full text-[9px] font-bold">
            {number}
          </span>
        )}
      </span>
      {children}
    </label>
  );
}

/**
 * The five filters, the dates and the tactical-areas map. The governorate
 * filter and the map's switches are the same state: picking one updates the
 * other.
 */
export function NewsFilters({
  value,
  onChange,
  pins,
  summary,
  wide = false,
}: {
  value: NewsFilterState;
  onChange: (next: NewsFilterState) => void;
  /** Pins of the items currently shown, drawn on the tactical map. */
  pins: LeafletPin[];
  /** A count or note shown beside the map button. */
  summary?: ReactNode;
  /** Lay the filters out on one row (wide pages). */
  wide?: boolean;
}) {
  const v = useTranslations("reportVocab");
  const [mapOpen, setMapOpen] = useState(false);
  const set = (patch: Partial<NewsFilterState>) => onChange({ ...value, ...patch });
  const toggleGovernorate = (key: GovernorateKey) =>
    set({
      governorates: value.governorates.includes(key)
        ? value.governorates.filter((k) => k !== key)
        : [...value.governorates, key],
    });

  const areas = useMemo<LeafletArea[]>(
    () =>
      governorateShapes
        .filter((shape) => value.governorates.includes(shape.key))
        .map((shape) => ({ id: shape.key, rings: shape.rings, tone: "var(--color-status-clear)" })),
    [value.governorates],
  );

  return (
    <div className="border-bone/14 bg-surface/40 space-y-2.5 rounded-xl border p-3">
      <div className={`grid gap-2 ${wide ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-2"}`}>
        <Filter number={1} label={v("newsFilters.scope")}>
          <select value={value.scope} onChange={(e) => set({ scope: e.target.value as Region | "" })} className={control}>
            <option value="">{v("newsFilters.all")}</option>
            {REGIONS.map((region) => (
              <option key={region} value={region}>
                {v(`regions.${region}`)}
              </option>
            ))}
          </select>
        </Filter>
        <Filter number={2} label={v("newsFilters.category")}>
          <select value={value.category} onChange={(e) => set({ category: e.target.value })} className={control}>
            <option value="">{v("newsFilters.all")}</option>
            {REPORT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {v(`categories.${c}`)}
              </option>
            ))}
          </select>
        </Filter>
        <Filter number={3} label={v("newsFilters.eventType")}>
          <details className="relative">
            <summary className={`${control} flex list-none items-center`}>
              <span className="truncate">
                {value.types.length === 0
                  ? v("newsFilters.all")
                  : value.types.map((type) => v(`classifications.${type}`)).join(", ")}
              </span>
            </summary>
            <div className="border-bone/16 absolute start-0 z-20 mt-1 max-h-64 w-56 overflow-y-auto rounded-lg border bg-white p-2 shadow-lg">
              {EVENT_CLASSIFICATIONS.map((type) => (
                <label key={type} className="hover:bg-surface flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs">
                  <input
                    type="checkbox"
                    checked={value.types.includes(type)}
                    onChange={() =>
                      set({
                        types: value.types.includes(type)
                          ? value.types.filter((x) => x !== type)
                          : [...value.types, type],
                      })
                    }
                  />
                  {v(`classifications.${type}`)}
                </label>
              ))}
            </div>
          </details>
        </Filter>
        <Filter number={4} label={v("newsFilters.governorate")}>
          <select
            value={value.governorates.length === 1 ? value.governorates[0] : value.governorates.length > 1 ? "__many" : ""}
            onChange={(e) => {
              if (e.target.value === "__many") return;
              set({ governorates: e.target.value ? [e.target.value as GovernorateKey] : [] });
            }}
            className={control}
          >
            <option value="">{v("newsFilters.all")}</option>
            {value.governorates.length > 1 && (
              <option value="__many">{v("newsFilters.governoratesSelected", { count: value.governorates.length })}</option>
            )}
            {GOVERNORATES.map(({ key }) => (
              <option key={key} value={key}>
                {v(`governorates.${key}`)}
              </option>
            ))}
          </select>
        </Filter>
      </div>
      <div className={`grid gap-2 ${wide ? "grid-cols-3 lg:grid-cols-[repeat(3,minmax(0,12rem))]" : "grid-cols-3"}`}>
        <Filter number={5} label={v("newsFilters.severity")}>
          <select value={value.severity} onChange={(e) => set({ severity: e.target.value })} className={control}>
            <option value="">{v("newsFilters.all")}</option>
            {EVENT_SEVERITIES.map((level) => (
              <option key={level} value={level}>
                {v(`severities.${level}`)}
              </option>
            ))}
          </select>
        </Filter>
        <Filter label={v("newsFilters.from")}>
          <input type="date" value={value.from} onChange={(e) => set({ from: e.target.value })} className={control} />
        </Filter>
        <Filter label={v("newsFilters.to")}>
          <input type="date" value={value.to} onChange={(e) => set({ to: e.target.value })} className={control} />
        </Filter>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setMapOpen((open) => !open)}
          aria-expanded={mapOpen}
          className="border-bone/30 text-bone hover:border-gold min-h-10 cursor-pointer rounded-full border px-4 text-xs font-medium transition-colors"
        >
          {v("newsFilters.tacticalAreas")}
          {value.governorates.length > 0 && ` · ${value.governorates.length}`}
        </button>
        {summary && <span className="text-bone/60 text-xs">{summary}</span>}
        {filtersActive(value) && (
          <button
            type="button"
            onClick={() => onChange(NO_NEWS_FILTERS)}
            className="text-gold-deep ms-auto cursor-pointer text-xs hover:underline"
          >
            {v("newsFilters.clear")}
          </button>
        )}
      </div>

      {mapOpen && (
        <div className="grid gap-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <ul className="border-bone/14 max-h-72 overflow-y-auto rounded-lg border bg-white py-1">
            {GOVERNORATES.map(({ key }) => {
              const on = value.governorates.includes(key);
              return (
                <li key={key}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    onClick={() => toggleGovernorate(key)}
                    className="hover:bg-surface flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-start text-xs"
                  >
                    {v(`governorates.${key}`)}
                    <span aria-hidden className={`relative h-4 w-7 shrink-0 rounded-full transition-colors ${on ? "bg-status-clear" : "bg-bone/20"}`}>
                      <span className={`absolute top-0.5 size-3 rounded-full bg-white shadow-sm transition-all ${on ? "end-0.5" : "start-0.5"}`} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="h-72 overflow-hidden rounded-lg">
            <IraqLeafletMap markers={pins} areas={areas.length > 0 ? areas : undefined} maskOutside ariaLabel={v("newsFilters.tacticalAreas")} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Map pins for a list of items, for the tactical map. */
export function pinsFor(entries: { id: string; title: string; places: EventPlace[] }[]): LeafletPin[] {
  return entries.flatMap((entry) =>
    entry.places.flatMap((place, i) => {
      const pin = placePin(place);
      return pin
        ? [{ id: `${entry.id}-${i}`, lat: pin.lat, lng: pin.lng, tone: "var(--color-status-critical)", label: entry.title }]
        : [];
    }),
  );
}
