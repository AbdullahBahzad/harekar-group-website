"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import type { LeafletPin } from "@/components/IraqLeafletMap";
import { autoFile } from "@/lib/auto-file";
import { governorateAt } from "@/lib/governorates";
import { inIraq, placePin, placesOf } from "@/lib/report-geo";
import { MiniMap, NewsTags, PlaceLines } from "@/components/news/NewsFilters";
import {
  EVENT_CLASSIFICATIONS,
  EVENT_SEVERITIES,
  GOVERNORATES,
  REGIONS,
  REPORT_CATEGORIES,
  type EventClassification,
  type EventPlace,
  type EventSeverity,
  type GovernorateKey,
  type ManualField,
  type Region,
  type ReportCategory,
  type ReportNewsItem,
} from "@/lib/report-shape";

// Leaflet touches `window` at import time.
const IraqLeafletMap = dynamic(() => import("@/components/IraqLeafletMap"), { ssr: false });

const input =
  "border-bone/16 bg-white text-bone focus:border-gold min-h-10 w-full rounded-md border px-2.5 text-xs outline-none";

/**
 * One story's details in the review panel, as the client's "add by hand"
 * page shows it: the tags it already has (a dot marks those entered by
 * hand), red dashed "+ …" buttons for whatever is missing, its places with
 * coordinates, and — opened from any of those — the editor: scope, category,
 * event type, severity, district, short summary, and a list of places, each
 * pinned by typing coordinates or by clicking the map.
 *
 * Everything changed here is recorded in `manual`, so the console, History
 * and the PDF can tell hand-entered details from automatic ones; a detail
 * added by hand otherwise works exactly like an automatic one.
 */
export default function EventEditor({
  item,
  onChange,
}: {
  item: ReportNewsItem;
  onChange: (patch: Partial<ReportNewsItem>) => void;
}) {
  const t = useTranslations("admin.reports");
  const v = useTranslations("reportVocab");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  /** What the last "Auto-fill from text" did, shown for a few seconds. */
  const [autoFillNote, setAutoFillNote] = useState<string | null>(null);

  const places = placesOf(item);
  const manual = item.manual ?? [];

  /** Applies a change and records the fields it touched as entered by hand. */
  const edit = (patch: Partial<ReportNewsItem>, fields: ManualField[]) =>
    onChange({ ...patch, manual: [...new Set([...manual, ...fields])] });

  /** Replaces the place list, keeping the single-place fields in step with the first. */
  const setPlaces = (next: EventPlace[], fields: ManualField[]) => {
    const first = next[0];
    edit(
      {
        places: next,
        governorate: first?.governorate ?? null,
        area: first?.area ?? null,
        latitude: first?.latitude ?? null,
        longitude: first?.longitude ?? null,
      },
      fields,
    );
  };
  const updatePlace = (index: number, patch: Partial<EventPlace>, fields: ManualField[]) =>
    setPlaces(
      places.map((place, i) => (i === index ? { ...place, ...patch } : place)),
      fields,
    );

  const openAt = (focus?: number) => {
    setOpen(true);
    if (focus !== undefined) setActive(focus);
  };

  const missing: { key: string; label: string; onClick: () => void }[] = [
    !item.category && { key: "category", label: v("newsFilters.category") },
    !item.classification && { key: "type", label: v("newsFilters.eventType") },
    places.length === 0 && { key: "governorate", label: v("newsFilters.governorate") },
    !item.severity && { key: "severity", label: v("newsFilters.severity") },
  ]
    .filter((m): m is { key: string; label: string } => Boolean(m))
    .map((m) => ({ ...m, onClick: () => openAt() }));

  // The map in the editor: every place's pin; clicking places the active one.
  const pins: LeafletPin[] = places.flatMap((place, i) => {
    const pin = placePin(place);
    return pin
      ? [{ id: `place-${i}`, lat: pin.lat, lng: pin.lng, tone: "var(--color-status-critical)", label: pin.label ?? undefined, selected: i === active }]
      : [];
  });

  const placeOnMap = (lat: number, lng: number) => {
    if (!inIraq(lat, lng)) return;
    const rounded = { latitude: Math.round(lat * 10000) / 10000, longitude: Math.round(lng * 10000) / 10000 };
    const governorate = governorateAt(lng, lat);
    if (places.length === 0 || active >= places.length) {
      setPlaces([...places, { governorate, area: null, ...rounded }], ["latitude", "longitude", "governorate"]);
      setActive(places.length);
    } else {
      updatePlace(
        active,
        { ...rounded, governorate: places[active].governorate ?? governorate },
        ["latitude", "longitude", ...(places[active].governorate ? [] : (["governorate"] as ManualField[]))],
      );
    }
  };

  return (
    <div className="border-bone/10 space-y-2 border-t pt-2">
      <div className="flex gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1">
            <NewsTags
              scope={item.region}
              category={item.category}
              classification={item.classification}
              governorates={places.map((p) => p.governorate)}
              severity={item.severity}
              manual={manual}
            />
            {missing.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={m.onClick}
                className="border-status-critical/60 text-status-critical hover:bg-status-critical/5 cursor-pointer rounded-full border border-dashed px-2 py-0.5 text-[10px]"
              >
                + {m.label}
              </button>
            ))}
          </div>
          <div className="space-y-0.5">
            <PlaceLines places={places} />
            {places.length === 0 && (
              <button
                type="button"
                onClick={() => openAt(0)}
                className="border-status-critical/60 text-status-critical hover:bg-status-critical/5 cursor-pointer rounded-full border border-dashed px-2 py-0.5 text-[10px]"
              >
                + {t("editor.addLocation")}
              </button>
            )}
          </div>
          {manual.length > 0 && (
            <p className="flex items-center gap-1.5 text-[10px]">
              <span className="rounded-full bg-[#fbeecb] px-2 py-0.5 font-medium text-[#7a5a12]">{t("editor.addedByHand")}</span>
              <span className="text-bone/45">{t("editor.addedByHandHint")}</span>
            </p>
          )}
        </div>
        <MiniMap places={places} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="border-bone/26 text-bone/75 hover:border-gold hover:text-gold-deep min-h-9 cursor-pointer rounded-md border px-3 text-[11px] transition-colors"
        >
          {open ? t("editor.close") : t("editor.edit")}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!item.title.trim() && !item.body.trim()) {
              setAutoFillNote(t("filing.autoFillEmpty"));
              return;
            }
            // Refile from the words; what this sets is automatic again.
            const { region, ...filing } = autoFile(item.title, item.body);
            // Nothing recognised in the words: say so, and keep what is there.
            if (!filing.classification && !filing.severity && (filing.places ?? []).length === 0 && !filing.area) {
              setAutoFillNote(t("filing.autoFillNothing"));
              setTimeout(() => setAutoFillNote(null), 6000);
              return;
            }
            // Say what changed — before, a click that found the same answers
            // looked like a button that did nothing (brief, 22 Dec 2026).
            const changed: string[] = [];
            if (filing.category !== item.category) changed.push(v("newsFilters.category"));
            if (filing.classification !== (item.classification ?? null)) changed.push(v("newsFilters.eventType"));
            if (filing.severity !== (item.severity ?? null)) changed.push(t("filing.severity"));
            const placeKey = (list: EventPlace[]) => list.map((p) => `${p.governorate}|${p.area}|${p.latitude}|${p.longitude}`).join(";");
            if (placeKey(filing.places ?? []) !== placeKey(places) || filing.area !== (item.area ?? null)) changed.push(t("filing.places"));
            if (region && region !== item.region) changed.push(v("newsFilters.scope"));
            if ((filing.shortSummary ?? null) !== (item.shortSummary ?? null)) changed.push(t("filing.shortSummary"));
            onChange({
              ...filing,
              ...(region ? { region } : {}),
              manual: manual.filter((f) => !["category", "classification", "severity", "governorate", "area", "latitude", "longitude", "region"].includes(f)),
            });
            setAutoFillNote(
              changed.length > 0
                ? t("filing.autoFillChanged", { fields: changed.join(", ") })
                : t("filing.autoFillSame"),
            );
            setTimeout(() => setAutoFillNote(null), 6000);
          }}
          className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink min-h-9 cursor-pointer rounded-md border px-3 text-[11px] transition-colors"
        >
          {t("filing.autoFill")}
        </button>
        {autoFillNote && (
          <span role="status" className="text-bone/70 text-[11px]">
            {autoFillNote}
          </span>
        )}
      </div>

      {open && (
        <div className="border-gold/50 space-y-3 rounded-lg border bg-[#fbfaf6] p-3">
          <div className="grid grid-cols-2 gap-2">
            <Labelled label={v("newsFilters.scope")}>
              <select
                value={item.region}
                onChange={(e) => edit({ region: e.target.value as Region }, ["region"])}
                className={`${input} cursor-pointer`}
              >
                {REGIONS.map((region) => (
                  <option key={region} value={region}>
                    {v(`regions.${region}`)}
                  </option>
                ))}
              </select>
            </Labelled>
            <Labelled label={`${v("newsFilters.category")} *`}>
              <select
                value={item.category ?? ""}
                onChange={(e) => edit({ category: (e.target.value || null) as ReportCategory | null }, ["category"])}
                className={`${input} cursor-pointer ${item.category ? "" : "border-status-critical/60"}`}
              >
                <option value="">{t("filing.choose")}</option>
                {REPORT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {v(`categories.${c}`)}
                  </option>
                ))}
              </select>
            </Labelled>
            <Labelled label={v("newsFilters.eventType")}>
              <select
                value={item.classification ?? ""}
                onChange={(e) =>
                  edit({ classification: (e.target.value || null) as EventClassification | null }, ["classification"])
                }
                className={`${input} cursor-pointer`}
              >
                <option value="">{t("filing.none")}</option>
                {EVENT_CLASSIFICATIONS.map((kind) => (
                  <option key={kind} value={kind}>
                    {v(`classifications.${kind}`)}
                  </option>
                ))}
              </select>
            </Labelled>
            <Labelled label={v("newsFilters.severity")}>
              <select
                value={item.severity ?? ""}
                onChange={(e) => edit({ severity: (e.target.value || null) as EventSeverity | null }, ["severity"])}
                className={`${input} cursor-pointer`}
              >
                <option value="">{t("filing.none")}</option>
                {EVENT_SEVERITIES.map((level) => (
                  <option key={level} value={level}>
                    {v(`severities.${level}`)}
                  </option>
                ))}
              </select>
            </Labelled>
          </div>

          {/* ---- places: one row each, plus the map ---- */}
          <div className="grid gap-3">
            <div className="space-y-2">
              {places.map((place, i) => (
                <div
                  key={i}
                  className={`rounded-md border p-2 ${i === active ? "border-gold/70 bg-white" : "border-bone/14 bg-white/60"}`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                      <input type="radio" checked={i === active} onChange={() => setActive(i)} />
                      {t("editor.place", { number: i + 1 })}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaces(places.filter((_, idx) => idx !== i), ["governorate"]);
                        setActive(0);
                      }}
                      className="text-bone/50 hover:text-status-critical cursor-pointer text-[11px]"
                    >
                      {t("editor.removePlace")}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Labelled label={v("newsFilters.governorate")}>
                      <select
                        value={place.governorate ?? ""}
                        onChange={(e) =>
                          updatePlace(i, { governorate: (e.target.value || null) as GovernorateKey | null }, ["governorate"])
                        }
                        className={`${input} cursor-pointer`}
                      >
                        <option value="">{t("filing.none")}</option>
                        {GOVERNORATES.map(({ key }) => (
                          <option key={key} value={key}>
                            {v(`governorates.${key}`)}
                          </option>
                        ))}
                      </select>
                    </Labelled>
                    <Labelled label={t("editor.placeName")}>
                      <input
                        value={place.area ?? ""}
                        onChange={(e) => updatePlace(i, { area: e.target.value || null }, ["area"])}
                        className={input}
                      />
                    </Labelled>
                    <Labelled label={t("filing.latitude")}>
                      <input
                        dir="ltr"
                        inputMode="decimal"
                        value={place.latitude ?? ""}
                        onChange={(e) => {
                          const n = e.target.value.trim() === "" ? null : Number(e.target.value);
                          updatePlace(i, { latitude: n !== null && Number.isFinite(n) ? n : null }, ["latitude"]);
                        }}
                        className={`${input} text-start`}
                      />
                    </Labelled>
                    <Labelled label={t("filing.longitude")}>
                      <input
                        dir="ltr"
                        inputMode="decimal"
                        value={place.longitude ?? ""}
                        onChange={(e) => {
                          const n = e.target.value.trim() === "" ? null : Number(e.target.value);
                          updatePlace(i, { longitude: n !== null && Number.isFinite(n) ? n : null }, ["longitude"]);
                        }}
                        className={`${input} text-start`}
                      />
                    </Labelled>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPlaces([...places, { governorate: null, area: null, latitude: null, longitude: null }], ["governorate"]);
                  setActive(places.length);
                }}
                className="border-bone/26 text-bone/75 hover:border-gold hover:text-gold-deep min-h-9 cursor-pointer rounded-md border border-dashed px-3 text-[11px]"
              >
                + {t("editor.addPlace")}
              </button>
              <Labelled label={t("filing.district")}>
                <input value={item.district ?? ""} onChange={(e) => onChange({ district: e.target.value || null })} className={input} />
              </Labelled>
              {item.region === "KURDISTAN" && (
                <Labelled label={t("filing.shortSummary")}>
                  <textarea
                    value={item.shortSummary ?? ""}
                    onChange={(e) => onChange({ shortSummary: e.target.value || null })}
                    rows={2}
                    placeholder={t("filing.shortSummaryHint")}
                    className="border-bone/16 bg-white text-bone focus:border-gold w-full resize-y rounded-md border px-2.5 py-2 text-xs outline-none"
                  />
                </Labelled>
              )}
            </div>
            <div>
              <div className="h-64 overflow-hidden rounded-md">
                <IraqLeafletMap markers={pins} onMapClick={placeOnMap} maskOutside ariaLabel={t("editor.mapHint")} />
              </div>
              <p className="text-bone/55 mt-1 text-center text-[11px]">{t("editor.mapHint")}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Labelled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-bone/60 mb-1 block text-[11px]">{label}</span>
      {children}
    </label>
  );
}
