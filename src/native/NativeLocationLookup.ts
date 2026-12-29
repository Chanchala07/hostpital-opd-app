// Spec of the app's own native module "LocationLookup" (Android, Kotlin:
// android/app/src/main/java/com/hospitalopdapp/location). React Native's
// codegen builds the Java base class from this file (package.json
// "codegenConfig"), so keep it to types codegen understands.

import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/** Where the phone is, and what Android's Geocoder calls that place. */
export type NativePlace = {
  latitude: number;
  longitude: number;
  /** e.g. "IT Park", or a house number */
  featureName: string | null;
  /** Street */
  thoroughfare: string | null;
  /** Area of the city, e.g. "Kothrud" */
  subLocality: string | null;
  /** City, e.g. "Pune" */
  locality: string | null;
  /** District */
  subAdminArea: string | null;
  /** State, e.g. "Maharashtra" */
  adminArea: string | null;
  postalCode: string | null;
};

export type NativeGeoPoint = { latitude: number; longitude: number };

export interface Spec extends TurboModule {
  /** The phone's location setting (the quick-settings "Location" tile). */
  isLocationEnabled(): Promise<boolean>;
  /**
   * The current position and its place name. Rejects with PERMISSION_DENIED,
   * LOCATION_OFF or TIMEOUT.
   */
  getCurrentPlace(timeoutMs: number): Promise<NativePlace>;
  /** An address as a map point. Rejects with NOT_FOUND. */
  geocode(query: string): Promise<NativeGeoPoint>;
}

/** null where the module isn't built in (iOS for now, tests, older builds). */
export default TurboModuleRegistry.get<Spec>('LocationLookup');
