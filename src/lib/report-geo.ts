import { IRAQ_BOUNDS } from "@/data/iraq";
import type { EventPlace, ReportNewsItem } from "@/lib/report-shape";
import { capitalOf } from "@/lib/places";

/**
 * Where a report event goes on an event map.
 *
 * Safe to import from client components: plain data and arithmetic only.
 */

/** Whether a coordinate is plausibly inside Iraq (its bounding box). */
export function inIraq(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= IRAQ_BOUNDS.minLat &&
    lat <= IRAQ_BOUNDS.maxLat &&
    lng >= IRAQ_BOUNDS.minLon &&
    lng <= IRAQ_BOUNDS.maxLon
  );
}

export type EventPin = {
  lat: number;
  lng: number;
  /** Always false now: a governorate-only place is pinned at its capital, by
   * the client's convention, and a story with no place gets no pin at all.
   * Kept so map legends can still tell the two apart if that ever changes. */
  approximate: boolean;
  /** The place's label: its town, else its governorate's capital. */
  label: string | null;
};

/** The places of an item: its `places` list, or the single-place fields. */
export function placesOf(item: ReportNewsItem): EventPlace[] {
  if (item.places && item.places.length > 0) return item.places;
  if (item.governorate || (item.latitude != null && item.longitude != null)) {
    return [
      {
        governorate: item.governorate ?? null,
        area: item.area ?? null,
        latitude: item.latitude ?? null,
        longitude: item.longitude ?? null,
      },
    ];
  }
  return [];
}

/** Where one place goes on a map: its own pin, else its governorate capital. */
export function placePin(place: EventPlace): EventPin | null {
  if (
    typeof place.latitude === "number" &&
    typeof place.longitude === "number" &&
    inIraq(place.latitude, place.longitude)
  ) {
    return { lat: place.latitude, lng: place.longitude, approximate: false, label: place.area };
  }
  if (place.governorate) {
    const capital = capitalOf(place.governorate);
    return { lat: capital.lat, lng: capital.lng, approximate: false, label: place.area ?? capital.name };
  }
  return null;
}

/**
 * Every pin for an event — one per place it names. Empty when the story names
 * no place: it is listed as "No location", never given a guessed pin.
 */
export function eventPins(item: ReportNewsItem): EventPin[] {
  return placesOf(item)
    .map(placePin)
    .filter((pin): pin is EventPin => pin !== null);
}
