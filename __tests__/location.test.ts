/**
 * @format
 */

import { Linking, PermissionsAndroid, Platform } from 'react-native';
import {
  findMe,
  geocode,
  hasLocationPermission,
  LOCATE_TIMEOUT_MS,
  locationSupported,
  openLocationSettings,
  placeName,
} from '../src/utils/location';
import LocationLookup, {
  type NativePlace,
} from '../src/native/NativeLocationLookup';

jest.mock('../src/native/NativeLocationLookup', () => ({
  __esModule: true,
  default: {
    isLocationEnabled: jest.fn(),
    getCurrentPlace: jest.fn(),
    geocode: jest.fn(),
  },
}));
const mockNative = LocationLookup as unknown as Record<
  'isLocationEnabled' | 'getCurrentPlace' | 'geocode',
  jest.Mock
>;

const PLACE: NativePlace = {
  latitude: 21.13,
  longitude: 79.06,
  featureName: '8Q5W+X2',
  thoroughfare: 'Wardha Road',
  subLocality: 'IT Park',
  locality: 'Nagpur',
  subAdminArea: 'Nagpur District',
  adminArea: 'Maharashtra',
  postalCode: '440022',
};

const { GRANTED, DENIED, NEVER_ASK_AGAIN } = PermissionsAndroid.RESULTS;
const FINE = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
const COARSE = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;

let check: jest.SpyInstance;
let request: jest.SpyInstance;

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'android');
  check = jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  request = jest.spyOn(PermissionsAndroid, 'requestMultiple');
  mockNative.isLocationEnabled.mockReset().mockResolvedValue(true);
  mockNative.getCurrentPlace.mockReset().mockResolvedValue(PLACE);
  mockNative.geocode.mockReset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

const allow = (fine: string, coarse: string) =>
  request.mockResolvedValue({ [FINE]: fine, [COARSE]: coarse });

test('the place is named by its area, else place, street or city (no plus codes or house numbers)', () => {
  expect(placeName(PLACE)).toBe('IT Park');
  expect(placeName({ ...PLACE, subLocality: null })).toBe('Wardha Road');
  expect(
    placeName({ ...PLACE, subLocality: null, featureName: 'Zero Mile' }),
  ).toBe('Zero Mile');
  expect(
    placeName({
      ...PLACE,
      subLocality: null,
      featureName: '12',
      thoroughfare: null,
    }),
  ).toBe('Nagpur');
  expect(
    placeName({
      ...PLACE,
      subLocality: null,
      featureName: null,
      thoroughfare: null,
      locality: null,
      subAdminArea: null,
    }),
  ).toBe('your location');
});

test('allowed: finds the place', async () => {
  check.mockResolvedValueOnce(false).mockResolvedValueOnce(true); // approximate
  expect(await findMe(false)).toEqual({
    latitude: 21.13,
    longitude: 79.06,
    name: 'IT Park',
    city: 'Nagpur',
    state: 'Maharashtra',
    pincode: '440022',
  });
  expect(mockNative.getCurrentPlace).toHaveBeenCalledWith(LOCATE_TIMEOUT_MS);
  expect(request).not.toHaveBeenCalled();
});

test('not allowed: asks only when told to', async () => {
  await expect(findMe(false)).rejects.toMatchObject({
    code: 'PERMISSION_DENIED',
  });
  expect(request).not.toHaveBeenCalled();

  allow(DENIED, GRANTED); // approximate location is enough
  expect((await findMe(true)).name).toBe('IT Park');

  allow(DENIED, DENIED);
  await expect(findMe(true)).rejects.toMatchObject({
    code: 'PERMISSION_DENIED',
    message: 'Allow location to see the doctors near you.',
  });
  allow(NEVER_ASK_AGAIN, NEVER_ASK_AGAIN);
  await expect(findMe(true)).rejects.toMatchObject({
    code: 'PERMISSION_BLOCKED',
  });
});

test('location off, slow or failing: says which', async () => {
  check.mockResolvedValue(true);
  mockNative.isLocationEnabled.mockResolvedValueOnce(false);
  await expect(findMe(true)).rejects.toMatchObject({ code: 'LOCATION_OFF' });
  expect(mockNative.getCurrentPlace).not.toHaveBeenCalled();

  mockNative.getCurrentPlace.mockRejectedValueOnce({ code: 'TIMEOUT' });
  await expect(findMe(true)).rejects.toMatchObject({ code: 'TIMEOUT' });
  mockNative.getCurrentPlace.mockRejectedValueOnce(new Error('boom'));
  await expect(findMe(true)).rejects.toMatchObject({ code: 'FAILED' });
});

test('the city falls back to the district', async () => {
  check.mockResolvedValue(true);
  mockNative.getCurrentPlace.mockResolvedValueOnce({
    ...PLACE,
    locality: null,
  });
  expect((await findMe(true)).city).toBe('Nagpur District');
});

test('iOS (no module yet): not supported, never asks', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  expect(locationSupported()).toBe(false);
  expect(await hasLocationPermission()).toBe(false);
  await expect(findMe(true)).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  expect(request).not.toHaveBeenCalled();
});

test('geocode: a point, or null when not found', async () => {
  mockNative.geocode.mockResolvedValueOnce({ latitude: 1, longitude: 2 });
  expect(await geocode('Kothrud, Pune')).toEqual({ latitude: 1, longitude: 2 });
  mockNative.geocode.mockRejectedValueOnce({ code: 'NOT_FOUND' });
  expect(await geocode('Nowhere')).toBeNull();
});

test('"Turn on location" opens the location settings, else the app settings', async () => {
  const sendIntent = jest
    .spyOn(Linking, 'sendIntent')
    .mockRejectedValueOnce(new Error('no such screen'));
  const openSettings = jest
    .spyOn(Linking, 'openSettings')
    .mockResolvedValue(undefined);
  await openLocationSettings();
  expect(sendIntent).toHaveBeenCalledWith(
    'android.settings.LOCATION_SOURCE_SETTINGS',
  );
  expect(openSettings).toHaveBeenCalled();
});
