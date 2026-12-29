// "Near me" when booking: the phone's location and the place's name, asked
// for only when the patient wants it. Android only for now (the native
// module is the app's own: src/native/NativeLocationLookup.ts).

import { Linking, PermissionsAndroid, Platform } from 'react-native';
import LocationLookup, {
  type NativePlace,
} from '../native/NativeLocationLookup';

export type GeoPoint = { latitude: number; longitude: number };

export type CurrentPlace = GeoPoint & {
  /** What to call it: "IT Park" (the area or street), else the city. */
  name: string;
  city: string | null;
  state: string | null;
  pincode: string | null;
};

export type LocationProblem =
  /** No location module in this build (iOS for now, or an older app). */
  | 'UNAVAILABLE'
  /** "Don't allow" this time: can be asked again. */
  | 'PERMISSION_DENIED'
  /** "Don't allow" for good: only the app's settings can change it. */
  | 'PERMISSION_BLOCKED'
  /** The phone's Location is off. */
  | 'LOCATION_OFF'
  | 'TIMEOUT'
  | 'FAILED';

const MESSAGES: Record<LocationProblem, string> = {
  UNAVAILABLE: 'Finding doctors near you is not available on this phone yet.',
  PERMISSION_DENIED: 'Allow location to see the doctors near you.',
  PERMISSION_BLOCKED:
    'Location is not allowed for this app. Allow it in Settings → Permissions → Location.',
  LOCATION_OFF:
    'Your phone’s location is off. Turn it on to see the doctors near you.',
  TIMEOUT:
    'Couldn’t find where you are. Try again, near a window or with mobile data on.',
  FAILED: 'Couldn’t find where you are. Please try again.',
};

export class LocationError extends Error {
  readonly code: LocationProblem;

  constructor(code: LocationProblem) {
    super(MESSAGES[code]);
    this.name = 'LocationError';
    this.code = code;
  }
}

/** How long to wait for a position before giving up. */
export const LOCATE_TIMEOUT_MS = 15000;

/** Can this build find the phone's location? */
export const locationSupported = () =>
  Platform.OS === 'android' && LocationLookup != null;

const FINE = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
const COARSE = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;

/** Allowed already (precise or approximate)? Never asks. */
export async function hasLocationPermission(): Promise<boolean> {
  if (!locationSupported()) {
    return false;
  }
  const [fine, coarse] = await Promise.all([
    PermissionsAndroid.check(FINE),
    PermissionsAndroid.check(COARSE),
  ]);
  return fine || coarse;
}

/** Android's question; approximate location is enough. */
async function askPermission() {
  const result = await PermissionsAndroid.requestMultiple([FINE, COARSE]);
  const answers = [result[FINE], result[COARSE]];
  if (answers.includes(PermissionsAndroid.RESULTS.GRANTED)) {
    return;
  }
  throw new LocationError(
    answers.includes(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)
      ? 'PERMISSION_BLOCKED'
      : 'PERMISSION_DENIED',
  );
}

/** A plus code ("8Q5W+X2") or a house number is no name for a place. */
const isName = (text: string | null): text is string =>
  !!text && !/^\d/.test(text) && !text.includes('+');

/**
 * "IT Park": the area, else the place or street, else the city. (A house
 * number or a plus code is skipped.)
 */
export function placeName(place: NativePlace): string {
  return (
    [
      place.subLocality,
      place.featureName,
      place.thoroughfare,
      place.locality,
      place.subAdminArea,
    ].find(isName) ?? 'your location'
  );
}

/**
 * Where the phone is. `ask`: may show Android's permission question (only
 * when the patient tapped "Near me"; never by itself).
 */
export async function findMe(ask: boolean): Promise<CurrentPlace> {
  if (!locationSupported() || !LocationLookup) {
    throw new LocationError('UNAVAILABLE');
  }
  if (!(await hasLocationPermission())) {
    if (!ask) {
      throw new LocationError('PERMISSION_DENIED');
    }
    await askPermission();
  }
  if (!(await LocationLookup.isLocationEnabled())) {
    throw new LocationError('LOCATION_OFF');
  }
  let place: NativePlace;
  try {
    place = await LocationLookup.getCurrentPlace(LOCATE_TIMEOUT_MS);
  } catch (e) {
    const code = (e as { code?: unknown } | null)?.code;
    throw new LocationError(
      code === 'LOCATION_OFF' ||
      code === 'PERMISSION_DENIED' ||
      code === 'TIMEOUT'
        ? code
        : 'FAILED',
    );
  }
  return {
    latitude: place.latitude,
    longitude: place.longitude,
    name: placeName(place),
    city: place.locality ?? place.subAdminArea,
    state: place.adminArea,
    pincode: place.postalCode,
  };
}

/** An address as a map point; null if it can't be found (or no module). */
export async function geocode(query: string): Promise<GeoPoint | null> {
  if (!LocationLookup) {
    return null;
  }
  try {
    const point = await LocationLookup.geocode(query);
    return { latitude: point.latitude, longitude: point.longitude };
  } catch {
    return null;
  }
}

/** The phone's Location settings (to turn it on). */
export const openLocationSettings = () =>
  Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS').catch(() =>
    Linking.openSettings(),
  );

/** This app's settings (to allow location after "Don't allow" for good). */
export const openAppSettings = () => Linking.openSettings();
