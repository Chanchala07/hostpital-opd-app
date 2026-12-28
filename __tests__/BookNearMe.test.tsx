/**
 * @format
 */

import React from 'react';
import { Alert } from 'react-native';
import * as bookingApi from '../src/api/booking';
import type { Facility, PortalDoctor } from '../src/api/booking';
import * as profileApi from '../src/api/profile';
import BookAppointmentScreen from '../src/screens/patient/BookAppointmentScreen';
import {
  addressLine,
  clearClinicPoints,
  clinicPoint,
  distanceKm,
  distanceLabel,
  findNear,
  NEAR_KM,
} from '../src/screens/patient/places';
import * as location from '../src/utils/location';
import { LocationError, type CurrentPlace } from '../src/utils/location';
import { flush, mount, pinDate, unmountAll } from '../test-utils/render';

jest.mock('../src/api/booking', () => ({
  getFacilities: jest.fn(),
  getDoctors: jest.fn(),
  getSlots: jest.fn(),
  bookAppointment: jest.fn(),
}));
jest.mock('../src/api/profile', () => ({
  ...jest.requireActual('../src/api/profile'),
  getMyProfile: jest.fn(),
}));
jest.mock('../src/utils/location', () => ({
  ...jest.requireActual('../src/utils/location'),
  locationSupported: jest.fn(),
  hasLocationPermission: jest.fn(),
  findMe: jest.fn(),
  geocode: jest.fn(),
  openLocationSettings: jest.fn(),
  openAppSettings: jest.fn(),
}));

const getFacilities = bookingApi.getFacilities as jest.Mock;
const getDoctors = bookingApi.getDoctors as jest.Mock;
const getSlots = bookingApi.getSlots as jest.Mock;
const bookAppointment = bookingApi.bookAppointment as jest.Mock;
const getMyProfile = profileApi.getMyProfile as jest.Mock;
const locationSupported = location.locationSupported as jest.Mock;
const hasLocationPermission = location.hasLocationPermission as jest.Mock;
const findMe = location.findMe as jest.Mock;
const geocode = location.geocode as jest.Mock;
const openLocationSettings = location.openLocationSettings as jest.Mock;
const openAppSettings = location.openAppSettings as jest.Mock;

const SUNRISE: Facility = {
  id: 1,
  name: 'Sunrise Clinic',
  address: '12 Karve Road, Kothrud',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '411038',
};
const LAKEVIEW: Facility = {
  id: 2,
  name: 'Lakeview Clinic',
  address: 'Plot 4, Baner Road',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '411045',
};
const COASTAL: Facility = {
  id: 3,
  name: 'Coastal Care',
  address: 'Hill Road, Bandra',
  city: 'Mumbai',
  state: 'Maharashtra',
  pincode: '400050',
};
const CLINICS = [SUNRISE, LAKEVIEW, COASTAL];

/** Where each clinic is on the map (what the Geocoder would say). */
const POINTS: Record<string, { latitude: number; longitude: number }> = {
  Kothrud: { latitude: 18.5074, longitude: 73.8077 },
  Baner: { latitude: 18.559, longitude: 73.7868 },
  Bandra: { latitude: 19.0596, longitude: 72.8295 },
};
const lookUp = async (query: string) =>
  Object.entries(POINTS).find(([area]) => query.includes(area))?.[1] ?? null;

/** Me: in Kothrud, Pune (the Geocoder calls the area "IT Park" here). */
const ME: CurrentPlace = {
  latitude: 18.51,
  longitude: 73.81,
  name: 'IT Park',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '411038',
};

const session = (weekday: number) => ({
  weekday,
  weekdayLabel: '',
  startTime: '09:00',
  endTime: '10:00',
  slotMinutes: 15,
});
const doctor = (
  id: number,
  fullName: string,
  departmentName: string,
): PortalDoctor => ({
  id,
  fullName,
  departmentId: departmentName.length,
  departmentName,
  specialization: null,
  qualification: 'MBBS',
  consultationFee: 500,
  availability: { status: 'available', label: 'In OPD' },
  opdDaysLabel: 'Daily',
  schedule: [0, 1, 2, 3, 4, 5, 6].map(session),
});
const DOCTORS: Record<number, PortalDoctor[]> = {
  1: [doctor(11, 'Dr. Sarah Johnson', 'General Medicine')],
  2: [
    doctor(21, 'Dr. Meera Iyer', 'Dermatology'),
    doctor(22, 'Dr. Kiran Patil', 'General Medicine'),
  ],
  3: [doctor(31, 'Dr. Farah Khan', 'Dermatology')],
};

beforeEach(() => {
  pinDate(new Date(2026, 11, 28, 8, 0));
  clearClinicPoints();
  getMyProfile.mockReset().mockResolvedValue({
    user: { id: 31, role: 'patient', fullName: 'Ritu Sharma' },
    profiles: [{ id: 58, fullName: 'Ritu Sharma' }],
  });
  getFacilities.mockReset().mockResolvedValue(CLINICS);
  getDoctors.mockReset().mockImplementation(async (id: number) => DOCTORS[id]);
  getSlots
    .mockReset()
    .mockImplementation(async (_d: number, _f: number, date: string) => ({
      date,
      hasOpd: true,
      sessions: [session(0)],
      slots: [{ time: '09:00', state: 'open', label: '' }],
    }));
  bookAppointment.mockReset();
  locationSupported.mockReset().mockReturnValue(true);
  hasLocationPermission.mockReset().mockResolvedValue(false);
  findMe.mockReset().mockResolvedValue(ME);
  geocode.mockReset().mockImplementation(lookUp);
  openLocationSettings.mockReset();
  openAppSettings.mockReset();
});

afterEach(async () => {
  await unmountAll();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const renderBooking = () =>
  mount(
    <BookAppointmentScreen
      navigation={{ goBack: jest.fn(), navigate: jest.fn() } as never}
      route={{ key: 'BookAppointment', name: 'BookAppointment' } as never}
    />,
  );

type Screen = Awaited<ReturnType<typeof renderBooking>>;

/** The doctors listed, as "clinic-doctor", in order. */
const listed = (s: Screen) => [
  ...new Set(s.ids(/^result-/).map(id => id.replace('result-', ''))),
];
const chipOn = (s: Screen) =>
  s.byId('near-me').props.accessibilityState.selected;

test('"Near me": finds where I am and lists the nearest doctors first; picking one books there', async () => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  bookAppointment.mockResolvedValue({
    slotTime: '09:00',
    token: null,
    doctor: { fullName: 'Dr. Meera Iyer' },
  });
  const s = await renderBooking();
  expect(s.textIn('near-me')).toBe('Near me');
  expect(findMe).not.toHaveBeenCalled(); // nothing asked by itself
  expect(s.exists('confirm-booking')).toBe(true);

  await s.press('near-me');
  expect(findMe).toHaveBeenCalledWith(true); // may ask for the permission
  expect(chipOn(s)).toBe(true);
  expect(s.textIn('near-me')).toBe('Near IT Park');
  expect(s.textIn('search-count')).toBe('3 doctors near IT Park');
  // Kothrud (where I am) first, then Baner; Mumbai is too far.
  expect(listed(s)).toEqual(['1-11', '2-21', '2-22']);
  expect(s.textIn('result-1-11')).toContain(
    'Sunrise Clinic\nUnder 1 km away · 12 Karve Road, Kothrud, Pune',
  );
  const baner = distanceLabel(distanceKm(ME, POINTS.Baner));
  expect(s.textIn('result-2-21')).toContain(`${baner} away · Plot 4`);
  expect(s.exists('confirm-booking')).toBe(false); // the form steps aside

  await s.press('result-2-21');
  expect(chipOn(s)).toBe(false); // list closed
  expect(s.textIn('near-me')).toBe('Near IT Park'); // still knows where I am
  expect(s.textIn('facility-select')).toBe('Lakeview Clinic');
  await s.press('tag-Fever');
  await s.press('confirm-booking');
  expect(bookAppointment.mock.calls[0][0]).toMatchObject({
    facilityId: 2,
    doctorId: 21,
    date: '2026-12-28',
  });
});

test('location already allowed: the chip names the place, without asking or listing', async () => {
  hasLocationPermission.mockResolvedValue(true);
  const s = await renderBooking();
  await flush();
  expect(findMe).toHaveBeenCalledWith(false);
  expect(s.textIn('near-me')).toBe('Near IT Park');
  expect(chipOn(s)).toBe(false);
  expect(s.exists('confirm-booking')).toBe(true);
});

test('typing narrows the doctors near me; ✕ goes back to the form', async () => {
  const s = await renderBooking();
  const before = s.textIn('booking-summary');
  await s.press('near-me');
  await s.type('booking-search', 'dermatology');
  expect(s.textIn('search-count')).toBe('1 doctor near IT Park');
  expect(listed(s)).toEqual(['2-21']); // not Dr. Khan in Mumbai
  await s.type('booking-search', 'farah');
  expect(s.textIn('search-empty')).toContain(
    'No doctor matches “farah” near IT Park',
  );
  await s.press('clear-search');

  await s.press('clear-near');
  expect(chipOn(s)).toBe(false);
  expect(s.textIn('booking-summary')).toBe(before); // the picks are kept
});

test('no clinic near: says how far the nearest one is', async () => {
  // In Nagpur: the same state, but far from every clinic.
  findMe.mockResolvedValue({
    ...ME,
    latitude: 21.146,
    longitude: 79.088,
    city: 'Nagpur',
    pincode: '440022',
  });
  const s = await renderBooking();
  await s.press('near-me');
  expect(s.textIn('search-empty')).toMatch(/No doctors near IT Park yet/);
  expect(s.textIn('search-empty')).toMatch(
    new RegExp(
      `No clinic within ${NEAR_KM} km: the nearest is about \\d+ km away`,
    ),
  );
});

test('location off: "Turn on location" opens the settings; "Try again" then finds me', async () => {
  findMe.mockRejectedValueOnce(new LocationError('LOCATION_OFF'));
  const s = await renderBooking();
  await s.press('near-me');
  expect(s.textIn('near-error')).toContain('Your phone’s location is off.');
  expect(s.textIn('near-fix')).toBe('Turn on location');
  await s.press('near-fix');
  expect(openLocationSettings).toHaveBeenCalled();

  expect(s.textIn('near-retry')).toBe('Done? Try again');
  await s.press('near-retry');
  expect(listed(s)).toEqual(['1-11', '2-21', '2-22']);
});

test('permission: "Don\'t allow" can be asked again; for good, it opens the app settings', async () => {
  findMe
    .mockRejectedValueOnce(new LocationError('PERMISSION_DENIED'))
    .mockRejectedValueOnce(new LocationError('PERMISSION_BLOCKED'));
  const s = await renderBooking();
  await s.press('near-me');
  expect(s.textIn('near-error')).toContain('Allow location');
  expect(s.exists('near-fix')).toBe(false);
  await s.press('near-retry'); // "Allow location": asks again
  expect(findMe).toHaveBeenLastCalledWith(true);

  expect(s.textIn('near-fix')).toBe('Open settings');
  await s.press('near-fix');
  expect(openAppSettings).toHaveBeenCalled();
  await s.press('clear-near');
  expect(s.exists('near-error')).toBe(false);
  expect(s.exists('confirm-booking')).toBe(true);
});

test('✕ while still finding me: the late answer is ignored', async () => {
  let answer!: (place: CurrentPlace) => void;
  findMe.mockReturnValueOnce(
    new Promise<CurrentPlace>(resolve => {
      answer = resolve;
    }),
  );
  const s = await renderBooking();
  await s.press('near-me');
  expect(s.exists('near-loading')).toBe(true);
  expect(s.textIn('near-me')).toBe('Finding you…');
  await s.press('clear-near');
  answer(ME);
  await flush();
  expect(s.exists('search-results')).toBe(false);
  expect(s.exists('confirm-booking')).toBe(true);
});

test('no "Near me" where the phone can\'t find its location (iOS for now)', async () => {
  locationSupported.mockReturnValue(false);
  const s = await renderBooking();
  expect(s.exists('near-me')).toBe(false);
  expect(s.exists('filter-chips')).toBe(false);
  expect(hasLocationPermission).not.toHaveBeenCalled();
});

describe('near-me helpers', () => {
  test('distances and their labels', () => {
    const puneToMumbai = distanceKm(POINTS.Kothrud, POINTS.Bandra);
    expect(puneToMumbai).toBeGreaterThan(115);
    expect(puneToMumbai).toBeLessThan(125);
    expect(distanceKm(ME, ME)).toBe(0);
    expect([0.4, 1, 2.26, 9.74, 14.4].map(distanceLabel)).toEqual([
      'Under 1 km',
      '1 km',
      '2.5 km',
      '9.5 km',
      '14 km',
    ]);
  });

  test('a clinic on the map: its address, else its pincode and city; found ones are remembered', async () => {
    const look = jest.fn(async (query: string) =>
      query.startsWith('411045') ? POINTS.Baner : null,
    );
    expect(await clinicPoint(LAKEVIEW, look)).toEqual(POINTS.Baner);
    expect(look.mock.calls.map(c => c[0])).toEqual([
      'Plot 4, Baner Road, Pune, Maharashtra, 411045, India',
      '411045, Pune, Maharashtra, India',
    ]);
    await clinicPoint(LAKEVIEW, look);
    expect(look).toHaveBeenCalledTimes(2); // remembered

    // Not found (no internet?): asked again next time.
    const none = jest.fn(async () => null);
    expect(await clinicPoint(SUNRISE, none)).toBeNull();
    await clinicPoint(SUNRISE, none);
    expect(none).toHaveBeenCalledTimes(4);
  });

  test('which clinics are near: by distance; unknown ones by pincode, then city; other states skipped', async () => {
    const UNKNOWN_SAME_PIN = { ...SUNRISE, id: 4, address: 'Nowhere 1' };
    const UNKNOWN_SAME_CITY = {
      ...LAKEVIEW,
      id: 5,
      address: 'Nowhere 2',
      pincode: '',
    };
    const BENGALURU = {
      ...SUNRISE,
      id: 6,
      address: 'MG Road',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560001',
    };
    const look = jest.fn(async (query: string) =>
      query.includes('Nowhere') ||
      query.startsWith('411038') ||
      query.startsWith('Pune')
        ? null
        : lookUp(query),
    );
    const result = await findNear(
      ME,
      [
        UNKNOWN_SAME_CITY,
        BENGALURU,
        COASTAL,
        LAKEVIEW,
        UNKNOWN_SAME_PIN,
        SUNRISE,
      ],
      look,
    );
    expect(result.facilityIds).toEqual([1, 2, 4, 5]);
    expect(Object.keys(result.km).map(Number).sort()).toEqual([1, 2, 3]);
    expect(result.nearestKm).toBeNull();
    // Karnataka is never looked up.
    expect(look.mock.calls.some(c => c[0].includes('MG Road'))).toBe(false);
  });

  test('the address line does not repeat the city', () => {
    expect(addressLine(SUNRISE)).toBe('12 Karve Road, Kothrud, Pune');
    expect(addressLine({ ...SUNRISE, address: 'Kothrud, Pune 411038' })).toBe(
      'Kothrud, Pune 411038',
    );
    expect(addressLine({ ...SUNRISE, address: null })).toBe('Pune');
    expect(addressLine({ ...SUNRISE, address: null, city: null })).toBe('');
  });
});
