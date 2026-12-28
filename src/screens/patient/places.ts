// "Near me" when booking: clinic addresses on the map, distances, and which
// clinics count as near. Pure helpers (the lookup is passed in), easy to test.

import type { Facility } from '../../api/booking';
import {
  geocode,
  type CurrentPlace,
  type GeoPoint,
} from '../../utils/location';
import { searchable } from './bookingHelpers';

const text = (value: string | null | undefined) => (value ?? '').trim();

/** Same city / state / pincode, however it was typed ("pune " = "Pune"). */
const same = (a: string | null | undefined, b: string | null | undefined) =>
  !!searchable(text(a)) && searchable(text(a)) === searchable(text(b));

/** "12 Karve Road, Kothrud, Pune": the city is not repeated if it's there. */
export function addressLine(facility: Facility): string {
  const address = text(facility.address);
  const city = text(facility.city);
  const hasCity =
    !!city &&
    ` ${searchable(address)} `.includes(` ${searchable(city) || city} `);
  return [address, hasCity ? '' : city].filter(Boolean).join(', ');
}

/** Straight-line distance in km (haversine). */
export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "Under 1 km", "2.5 km", "14 km". */
export function distanceLabel(km: number): string {
  if (km < 1) {
    return 'Under 1 km';
  }
  return `${km < 10 ? Math.round(km * 2) / 2 : Math.round(km)} km`;
}

/** Clinics this close (km) count as near. */
export const NEAR_KM = 25;

/** Session cache of clinic map points, by address (only found ones). */
const points = new Map<string, Promise<GeoPoint | null>>();

/** Tests: forget the cached points. */
export const clearClinicPoints = () => points.clear();

/**
 * A clinic on the map: its full address, else its pincode and city (the
 * area's middle). Remembered for the session; a miss is tried again later.
 */
export function clinicPoint(
  facility: Facility,
  look: (query: string) => Promise<GeoPoint | null> = geocode,
): Promise<GeoPoint | null> {
  const where = [facility.city, facility.state, facility.pincode, 'India'];
  const full = [facility.address, ...where].map(text).filter(Boolean);
  const key = full.join(', ').toLowerCase();
  const cached = points.get(key);
  if (cached) {
    return cached;
  }
  const area = [facility.pincode, facility.city, facility.state, 'India']
    .map(text)
    .filter(Boolean);
  const lookup = (async () => {
    const point =
      (text(facility.address) ? await look(full.join(', ')) : null) ??
      (text(facility.pincode) || text(facility.city)
        ? await look(area.join(', '))
        : null);
    if (point == null) {
      points.delete(key); // no internet now? try again next time
    }
    return point;
  })();
  points.set(key, lookup);
  return lookup;
}

export type NearMe = {
  place: CurrentPlace;
  /** Clinic id → km, for the clinics found on the map. */
  km: Record<number, number>;
  /**
   * The clinics near me, nearest first: within NEAR_KM; or, not found on
   * the map, in my pincode, then my city.
   */
  facilityIds: number[];
  /** None near: how far the nearest clinic is (km), if known. */
  nearestKm: number | null;
};

/**
 * The clinics near where I am. Only clinics in my state are looked up
 * (others are far anyway), so it stays quick with many clinics.
 */
export async function findNear(
  place: CurrentPlace,
  facilities: Facility[],
  look?: (query: string) => Promise<GeoPoint | null>,
): Promise<NearMe> {
  const inMyState = facilities.filter(
    f => !place.state || !text(f.state) || same(f.state, place.state),
  );
  const found = await Promise.all(inMyState.map(f => clinicPoint(f, look)));
  const km: Record<number, number> = {};
  inMyState.forEach((f, i) => {
    const point = found[i];
    if (point) {
      km[f.id] = distanceKm(place, point);
    }
  });
  const near = inMyState
    .filter(f =>
      f.id in km
        ? km[f.id] <= NEAR_KM
        : same(f.pincode, place.pincode) || same(f.city, place.city),
    )
    .map(f => ({
      id: f.id,
      // Not on the map: after the measured ones, my pincode before my city.
      rank: f.id in km ? km[f.id] : same(f.pincode, place.pincode) ? 1e6 : 2e6,
    }))
    .sort((a, b) => a.rank - b.rank);
  const distances = Object.values(km);
  return {
    place,
    km,
    facilityIds: near.map(n => n.id),
    nearestKm:
      near.length === 0 && distances.length > 0 ? Math.min(...distances) : null,
  };
}
