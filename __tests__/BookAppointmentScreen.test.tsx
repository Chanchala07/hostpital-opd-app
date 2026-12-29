/**
 * @format
 */

import React from 'react';
import { Alert, Platform, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as bookingApi from '../src/api/booking';
import type { DaySlots, PortalDoctor, SlotDto } from '../src/api/booking';
import { ApiError } from '../src/api/client';
import { API_BASE_URL } from '../src/api/config';
import * as profileApi from '../src/api/profile';
import BookAppointmentScreen from '../src/screens/patient/BookAppointmentScreen';
import {
  buildReason,
  byDoctor,
  dayCaption,
  departmentsOf,
  experienceShown,
  findDoctors,
  HEALTH_PROBLEMS,
  keepDayIndex,
  keepSlot,
  nextOpdDates,
  periodOf,
  problemsIn,
  searchDoctors,
  slotsByPeriod,
  treats,
  toIsoDate,
  visitTypeFor,
} from '../src/screens/patient/bookingHelpers';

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

const getMyProfile = profileApi.getMyProfile as jest.Mock;
const getFacilities = bookingApi.getFacilities as jest.Mock;
const getDoctors = bookingApi.getDoctors as jest.Mock;
const getSlots = bookingApi.getSlots as jest.Mock;
const bookAppointment = bookingApi.bookAppointment as jest.Mock;
const androidOpen = DateTimePickerAndroid.open as jest.Mock;

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** Thursday 15 Oct 2026, 8:00 AM. */
const NOW = new Date(2026, 9, 15, 8, 0);

// --- API data ---------------------------------------------------------------

const ritu = {
  id: 58,
  patientCode: 'PT-10058',
  fullName: 'Ritu Sharma',
  dateOfBirth: '1992-03-14',
  gender: 'female' as const,
  age: 34,
  allergies: [],
  conditions: [],
};
const ME: profileApi.PatientMe = {
  user: {
    id: 31,
    role: 'patient',
    fullName: 'Ritu Sharma',
    phone: '+919876543210',
    email: 'ritu@gmail.com',
  },
  profiles: [ritu],
};
const SUNRISE = { id: 1, name: 'Sunrise Clinic', city: 'Pune', address: null };

const sessions = (weekdays: number[]) =>
  weekdays.map(weekday => ({
    weekday,
    weekdayLabel: '',
    startTime: '09:00',
    endTime: '10:00',
    slotMinutes: 15,
  }));
const doctor = (over: Partial<PortalDoctor>): PortalDoctor => ({
  id: 2,
  fullName: 'Dr. Sarah Johnson',
  departmentId: 1,
  departmentName: 'General Medicine',
  specialization: 'Internal Medicine',
  qualification: 'MBBS, MD',
  consultationFee: 500,
  availability: { status: 'available', label: 'In OPD' },
  opdDaysLabel: 'Mon–Sat',
  schedule: sessions([1, 2, 3, 4, 5, 6]),
  ...over,
});
const DOCTORS = [
  doctor({}),
  doctor({
    id: 4,
    fullName: 'Dr. Rajesh Mehta',
    specialization: null,
    consultationFee: 400,
    availability: { status: 'late', label: 'Late 15 min' },
    opdDaysLabel: 'Mon, Wed, Fri',
    schedule: sessions([1, 3, 5]),
  }),
  doctor({
    id: 6,
    fullName: 'Dr. Anita Rao',
    departmentId: 3,
    departmentName: 'Paediatrics',
    specialization: 'Paediatrics',
    consultationFee: 600,
    opdDaysLabel: 'Tue, Thu',
    schedule: sessions([2, 4]),
  }),
];

const TIMES = ['09:00', '09:15', '09:30', '09:45'];
const daySlots = (date: string, states: SlotDto['state'][]): DaySlots => ({
  date,
  hasOpd: true,
  sessions: sessions([0]),
  slots: states.map((state, i) => ({ time: TIMES[i], state, label: '' })),
});
/** Slots per "doctorId|date"; anything else is all open. */
let slotTable: Record<string, SlotDto['state'][]>;

beforeEach(() => {
  // Fake only Date; keep real timers so React and async code run normally.
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });
  slotTable = { '2|2026-10-15': ['past', 'full', 'open', 'few'] };
  getMyProfile.mockReset().mockResolvedValue(ME);
  getFacilities.mockReset().mockResolvedValue([SUNRISE]);
  getDoctors.mockReset().mockResolvedValue(DOCTORS);
  getSlots
    .mockReset()
    .mockImplementation(async (doctorId: number, _f: number, date: string) =>
      daySlots(
        date,
        slotTable[`${doctorId}|${date}`] ?? ['open', 'open', 'open', 'open'],
      ),
    );
  bookAppointment.mockReset();
  androidOpen.mockClear();
});

/** Screens rendered in a test: unmounted after it (stops their timers). */
const rendered: ReactTestRenderer.ReactTestRenderer[] = [];

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    rendered.splice(0).forEach(r => r.unmount());
  });
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function renderBooking() {
  const goBack = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <BookAppointmentScreen
          navigation={{ goBack, navigate: jest.fn() } as never}
          route={{ key: 'BookAppointment', name: 'BookAppointment' } as never}
        />
      </SafeAreaProvider>,
    );
  });
  rendered.push(renderer);
  const byId = (testID: string) => renderer.root.findAllByProps({ testID })[0];
  const textOf = (node: ReactTestRenderer.ReactTestInstance) =>
    node
      .findAllByType(Text)
      .map(t =>
        ([] as unknown[])
          .concat(t.props.children)
          .filter(c => typeof c === 'string' || typeof c === 'number')
          .join(''),
      )
      .join('\n');
  const textIn = (testID: string) => textOf(byId(testID));
  const allText = () => textOf(renderer.root);
  const summary = () => textIn('booking-summary');
  const press = (testID: string) =>
    ReactTestRenderer.act(async () => {
      await byId(testID).props.onPress();
    });
  const type = (testID: string, text: string) =>
    ReactTestRenderer.act(async () => {
      byId(testID).props.onChangeText(text);
    });
  /** Pull to refresh. */
  const pull = () =>
    ReactTestRenderer.act(async () => {
      const scroll = renderer.root.findAll(
        n => n.props.refreshControl != null,
      )[0];
      await scroll.props.refreshControl.props.onRefresh();
    });
  return { goBack, byId, textIn, allText, summary, press, type, pull };
}

test('loads profile, clinic, doctors and slots; picks the earliest free slot', async () => {
  const s = await renderBooking();
  expect(getDoctors).toHaveBeenCalledWith(1);
  // Dr. Johnson's next 5 OPD days (Mon–Sat) from Thu 15 Oct.
  expect(getSlots.mock.calls.map(c => c.slice(0, 3))).toEqual([
    [2, 1, '2026-10-15'],
    [2, 1, '2026-10-16'],
    [2, 1, '2026-10-17'],
    [2, 1, '2026-10-19'],
    [2, 1, '2026-10-20'],
  ]);

  expect(s.allText()).toContain('Sunrise Clinic · OPD visit');
  expect(s.textIn('dept-1')).toBe('General Medicine');
  expect(s.textIn('dept-3')).toBe('Paediatrics');
  expect(s.textIn('doctor-2')).toBe(
    'SJ\nDr. Sarah Johnson\nMBBS, MD · Internal Medicine\nMon–Sat · In OPD',
  );
  expect(s.textIn('doctor-4')).toBe(
    'RM\nDr. Rajesh Mehta\nMBBS, MD · General Medicine\nMon, Wed, Fri · Late 15 min',
  );
  expect(s.byId('doctor-6')).toBeUndefined(); // other department

  expect(s.textIn('date-0')).toBe('Today\n15\n2 left');
  expect(s.textIn('date-1')).toBe('Fri\n16\n4 left');
  expect(s.textIn('date-3')).toBe('Mon\n19\n4 left');
  expect(s.byId('slot-09:00')).toBeUndefined(); // past: not shown
  expect(s.byId('slot-09:15').props.disabled).toBe(true); // full
  expect(s.byId('period-morning')).toBeUndefined(); // one part of the day: no tabs
  expect(s.byId('slots-toggle')).toBeUndefined(); // short list
  expect(s.byId('slot-09:30').props.accessibilityState.selected).toBe(true);
  expect(s.summary()).toBe('Dr. Sarah Johnson · Today 15 · 09:30 AM');
  expect(s.allText()).toMatch(/09:30 AM\n₹500\n/); // fee next to the summary
  expect(s.textIn('booking-card')).toMatch(
    /Your booking\nDate\nToday 15\nTime\n09:30\nFee\n₹500/,
  );
});

test('a day that is over is "Closed", a booked-out day is "Full"', async () => {
  slotTable = {
    '2|2026-10-15': ['past', 'past', 'past', 'past'],
    '2|2026-10-16': ['full', 'past', 'full', 'full'],
  };
  const s = await renderBooking();
  expect(s.textIn('date-0')).toBe('Today\n15\nClosed');
  expect(s.textIn('date-1')).toBe('Fri\n16\nFull');
  expect(s.byId('date-0').props.disabled).toBe(true);
  expect(s.summary()).toMatch(/^Dr\. Sarah Johnson · Sat 17 · 09:00 AM/);
});

test('changing department or doctor loads that doctor’s days', async () => {
  const s = await renderBooking();
  getSlots.mockClear();
  await s.press('dept-3');
  expect(s.byId('doctor-6').props.accessibilityState.checked).toBe(true);
  // Dr. Rao works Tue & Thu.
  expect(getSlots.mock.calls.map(c => c[2])).toEqual([
    '2026-10-15',
    '2026-10-20',
    '2026-10-22',
    '2026-10-27',
    '2026-10-29',
  ]);
  expect(s.summary()).toBe('Dr. Anita Rao · Today 15 · 09:00 AM');
  expect(s.allText()).toMatch(/09:00 AM\n₹600\n/);

  await s.press('dept-1');
  await s.press('doctor-4');
  expect(s.textIn('date-0')).toBe('Fri\n16\n4 left');
  expect(s.summary()).toMatch(/^Dr\. Rajesh Mehta · Fri 16/);
});

test('needs a problem; then books with the right details (pending)', async () => {
  const alert = jest
    .spyOn(Alert, 'alert')
    .mockImplementation((_t, _m, buttons) => buttons?.[0]?.onPress?.());
  bookAppointment.mockResolvedValue({
    id: 900,
    appointmentCode: 'APT-900',
    opdDate: '2026-10-15',
    slotTime: '09:30',
    status: 'pending',
    statusLabel: 'Pending',
    token: null,
    doctor: { id: 2, fullName: 'Dr. Sarah Johnson', opdRoom: 'Room 103' },
    facility: { id: 1, name: 'Sunrise Clinic' },
  });
  const s = await renderBooking();

  await s.press('confirm-booking');
  expect(s.textIn('booking-error')).toBe(
    'Tell us briefly what the problem is.',
  );
  expect(bookAppointment).not.toHaveBeenCalled();

  await s.press('tag-Follow-up');
  await s.type('problem-input', 'Sugar review ');
  await s.press('confirm-booking');
  expect(bookAppointment).toHaveBeenCalledWith({
    patientId: 58,
    facilityId: 1,
    doctorId: 2,
    date: '2026-10-15',
    slotTime: '09:30',
    visitType: 'follow_up',
    reason: 'Follow-up — Sugar review',
    symptoms: ['Follow-up'],
  });
  expect(alert).toHaveBeenCalledWith(
    'Booking requested',
    expect.stringContaining('The clinic will confirm your booking'),
    expect.any(Array),
  );
  expect(s.goBack).toHaveBeenCalled();
});

test('when the server confirms straight away, the token is shown', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  bookAppointment.mockResolvedValue({
    id: 901,
    slotTime: '09:30',
    status: 'confirmed',
    token: { number: 15, label: 'A-15' },
    doctor: { id: 2, fullName: 'Dr. Sarah Johnson', opdRoom: 'Room 103' },
    facility: { id: 1, name: 'Sunrise Clinic' },
  });
  const s = await renderBooking();
  await s.press('tag-Fever');
  await s.press('confirm-booking');
  expect(alert.mock.lastCall?.[0]).toBe('Booking confirmed');
  expect(alert.mock.lastCall?.[1]).toMatch(
    /Dr\. Sarah Johnson · Today 15 · 09:30 AM\nYour token: A-15/,
  );
});

test('if the slot was just taken, it says so and refreshes that day', async () => {
  bookAppointment.mockRejectedValue(
    new ApiError('This slot was just booked', 409, 'SLOT_FULL'),
  );
  const s = await renderBooking();
  await s.press('tag-Fever');
  slotTable['2|2026-10-15'] = ['past', 'full', 'full', 'few'];
  getSlots.mockClear();
  await s.press('confirm-booking');
  expect(s.textIn('booking-error')).toBe('This slot was just booked');
  expect(getSlots).toHaveBeenCalledWith(2, 1, '2026-10-15');
  expect(s.byId('slot-09:30').props.disabled).toBe(true);
  expect(s.summary()).toMatch(/09:45 AM/);
});

describe('another date from the calendar', () => {
  /** Today (Thu 15 Oct) up to 90 days ahead. */
  const FIRST = new Date(2026, 9, 15);
  const LAST = new Date(2027, 0, 13);

  /** The doctor has no OPD on these dates (e.g. Sunday). */
  const noOpdOn = (dates: string[]) => {
    const base = getSlots.getMockImplementation()!;
    getSlots.mockImplementation(async (doctorId, facilityId, date) =>
      dates.includes(date)
        ? { date, hasOpd: false, sessions: [], slots: [] }
        : base(doctorId, facilityId, date),
    );
  };

  /** Android: the date chosen in the last opened system dialog. */
  const androidPick = (date: Date | undefined, type = 'set') =>
    ReactTestRenderer.act(async () => {
      androidOpen.mock.lastCall?.[0].onChange({ type }, date);
    });

  test('iOS: a calendar sheet; the picked date fills the last tile and is booked', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    bookAppointment.mockResolvedValue({
      id: 902,
      slotTime: '09:00',
      status: 'pending',
      token: null,
      doctor: { id: 2, fullName: 'Dr. Sarah Johnson', opdRoom: null },
      facility: { id: 1, name: 'Sunrise Clinic' },
    });
    const s = await renderBooking();
    expect(s.textIn('date-pick')).toBe('More\ndates');
    expect(s.byId('date-calendar-picker')).toBeUndefined();

    await s.press('date-pick');
    const picker = s.byId('date-calendar-picker');
    expect(picker.props).toMatchObject({
      mode: 'date',
      display: 'inline',
      minimumDate: FIRST,
      maximumDate: LAST,
      value: FIRST, // starts at the selected day
    });
    await ReactTestRenderer.act(async () => {
      picker.props.onChange({ type: 'set' }, new Date(2026, 10, 9));
    });
    getSlots.mockClear();
    await s.press('date-calendar-done');
    expect(getSlots).toHaveBeenCalledWith(2, 1, '2026-11-09');
    expect(s.byId('date-calendar-picker')).toBeUndefined();
    expect(s.textIn('date-pick')).toBe('Mon\n9\nNov');
    expect(s.byId('date-pick').props.accessibilityState.selected).toBe(true);
    expect(s.byId('date-0').props.accessibilityState.selected).toBe(false);
    expect(s.allText()).toContain('Date · November');
    expect(s.summary()).toBe('Dr. Sarah Johnson · Mon 9 Nov · 09:00 AM');

    // A tile takes the selection back; the picked date stays in its tile.
    await s.press('date-1');
    expect(s.summary()).toBe('Dr. Sarah Johnson · Fri 16 · 09:00 AM');
    expect(s.textIn('date-pick')).toBe('Mon\n9\nNov');
    // The calendar opens on the picked date; Done picks it again.
    await s.press('date-pick');
    expect(s.byId('date-calendar-picker').props.value).toEqual(
      new Date(2026, 10, 9),
    );
    await s.press('date-calendar-done');
    expect(s.summary()).toBe('Dr. Sarah Johnson · Mon 9 Nov · 09:00 AM');

    // Cancel changes nothing.
    await s.press('date-pick');
    await s.press('date-calendar-cancel');
    expect(s.byId('date-calendar-picker')).toBeUndefined();
    expect(s.summary()).toBe('Dr. Sarah Johnson · Mon 9 Nov · 09:00 AM');

    await s.press('tag-Fever');
    await s.press('confirm-booking');
    expect(bookAppointment.mock.calls[0][0]).toMatchObject({
      doctorId: 2,
      date: '2026-11-09',
      slotTime: '09:00',
    });
  });

  test('Android: the system calendar; a day without OPD or free slots is not taken', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    slotTable['2|2026-10-17'] = ['full', 'full', 'full', 'full'];
    slotTable['2|2026-11-14'] = ['full', 'full', 'past', 'full'];
    noOpdOn(['2026-10-25']);
    const s = await renderBooking();
    await s.press('date-pick');
    expect(s.byId('date-calendar-picker')).toBeUndefined(); // no sheet on Android
    expect(androidOpen).toHaveBeenCalledTimes(1);
    expect(androidOpen.mock.calls[0][0]).toMatchObject({
      mode: 'date',
      display: 'calendar',
      minimumDate: FIRST,
      maximumDate: LAST,
      value: FIRST,
    });

    // Cancelled: nothing happens.
    getSlots.mockClear();
    await androidPick(undefined, 'dismissed');
    expect(getSlots).not.toHaveBeenCalled();

    // A Sunday (the dialog may add a time of day): no OPD, nothing selected.
    await androidPick(new Date(2026, 9, 25, 14, 30));
    expect(getSlots).toHaveBeenCalledWith(2, 1, '2026-10-25');
    expect(s.textIn('date-note')).toBe(
      'Dr. Sarah Johnson has no OPD on Sun, 25 Oct. OPD days: Mon–Sat.',
    );
    expect(s.textIn('date-pick')).toBe('More\ndates');
    expect(s.summary()).toBe('Dr. Sarah Johnson · Today 15 · 09:30 AM');

    // Booked out.
    await androidPick(new Date(2026, 10, 14));
    expect(s.textIn('date-note')).toBe(
      'No free slots left on Sat, 14 Nov. Please pick another date.',
    );

    // A date that already has a tile: selected there, no new request.
    getSlots.mockClear();
    await androidPick(new Date(2026, 9, 17)); // its tile says "Full"
    expect(s.textIn('date-note')).toBe(
      'No free slots left on Sat, 17 Oct. Please pick another date.',
    );
    await androidPick(new Date(2026, 9, 19));
    expect(getSlots).not.toHaveBeenCalled();
    expect(s.byId('date-3').props.accessibilityState.selected).toBe(true);
    expect(s.byId('date-note')).toBeUndefined();
    expect(s.textIn('date-pick')).toBe('More\ndates');

    // Slots that can't be loaded say so.
    getSlots.mockRejectedValueOnce(new ApiError('Server is busy', 503, 'BUSY'));
    await androidPick(new Date(2026, 11, 1));
    expect(s.textIn('date-note')).toBe('Server is busy');
    expect(s.summary()).toMatch(/· Mon 19 ·/);
  });

  test('pull to refresh keeps the picked date; another doctor starts over', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const s = await renderBooking();
    await s.press('date-pick');
    await androidPick(new Date(2026, 10, 9));
    await s.press('slot-09:45');
    expect(s.summary()).toBe('Dr. Sarah Johnson · Mon 9 Nov · 09:45 AM');

    getSlots.mockClear();
    await s.pull();
    expect(getSlots.mock.calls.map(c => c[2])).toEqual([
      '2026-10-15',
      '2026-10-16',
      '2026-10-17',
      '2026-10-19',
      '2026-10-20',
      '2026-11-09',
    ]);
    expect(s.textIn('date-pick')).toBe('Mon\n9\nNov');
    expect(s.summary()).toBe('Dr. Sarah Johnson · Mon 9 Nov · 09:45 AM');

    await s.press('doctor-4');
    expect(s.textIn('date-pick')).toBe('More\ndates');
    expect(s.summary()).toMatch(/^Dr\. Rajesh Mehta · Fri 16/);
  });
});

describe('pull to refresh', () => {
  test('fresh slots; the doctor, date and time stay while still free', async () => {
    const s = await renderBooking();
    await s.press('doctor-4'); // Dr. Mehta: Fri 16, Mon 19, Wed 21…
    await s.press('date-1');
    await s.press('slot-09:45');
    expect(s.summary()).toBe('Dr. Rajesh Mehta · Mon 19 · 09:45 AM');

    getMyProfile.mockClear();
    getDoctors.mockClear();
    getSlots.mockClear();
    await s.pull();
    expect(getMyProfile).toHaveBeenCalledTimes(1);
    expect(getDoctors).toHaveBeenCalledWith(1);
    expect(getSlots.mock.calls.map(c => c.slice(0, 3))).toEqual([
      [4, 1, '2026-10-16'],
      [4, 1, '2026-10-19'],
      [4, 1, '2026-10-21'],
      [4, 1, '2026-10-23'],
      [4, 1, '2026-10-26'],
    ]);
    expect(s.summary()).toBe('Dr. Rajesh Mehta · Mon 19 · 09:45 AM');

    // Someone took 09:45: the first free time that day instead.
    slotTable['4|2026-10-19'] = ['open', 'open', 'open', 'full'];
    await s.pull();
    expect(s.byId('slot-09:45').props.disabled).toBe(true);
    expect(s.summary()).toBe('Dr. Rajesh Mehta · Mon 19 · 09:00 AM');

    // The whole day is gone: the first day with free slots.
    slotTable['4|2026-10-19'] = ['full', 'full', 'full', 'full'];
    await s.pull();
    expect(s.textIn('date-1')).toBe('Mon\n19\nFull');
    expect(s.summary()).toBe('Dr. Rajesh Mehta · Fri 16 · 09:00 AM');
  });

  test('a failed refresh keeps what is shown; a doctor who left is replaced', async () => {
    const s = await renderBooking();
    getMyProfile.mockRejectedValueOnce(
      new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
    );
    await s.pull();
    expect(s.textIn('refresh-error')).toBe("Can't reach the server.");
    expect(s.summary()).toBe('Dr. Sarah Johnson · Today 15 · 09:30 AM');

    // Dr. Johnson no longer takes bookings here.
    getDoctors.mockResolvedValue(DOCTORS.slice(1));
    await s.pull();
    expect(s.byId('refresh-error')).toBeUndefined();
    expect(s.byId('doctor-2')).toBeUndefined();
    expect(s.summary()).toMatch(/^Dr\. Rajesh Mehta · Fri 16 · 09:00 AM/);
  });

  test('after a failed first load, pulling loads the page', async () => {
    getMyProfile.mockRejectedValueOnce(
      new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
    );
    const s = await renderBooking();
    expect(s.byId('account-error')).toBeDefined();
    await s.pull();
    expect(s.byId('account-error')).toBeUndefined();
    expect(s.summary()).toBe('Dr. Sarah Johnson · Today 15 · 09:30 AM');
  });
});

test('family members and several clinics can be chosen', async () => {
  getMyProfile.mockResolvedValue({
    ...ME,
    profiles: [ritu, { ...ritu, id: 59, fullName: 'Aarav Sharma' }],
  });
  getFacilities.mockResolvedValue([
    SUNRISE,
    { id: 2, name: 'Lakeview Clinic', city: null, address: null },
  ]);
  bookAppointment.mockResolvedValue({
    slotTime: '09:30',
    token: null,
    doctor: { fullName: 'Dr. Sarah Johnson' },
  });
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const s = await renderBooking();
  expect(s.textIn('patient-58')).toBe('Ritu Sharma');
  expect(s.byId('patient-58').props.accessibilityState.selected).toBe(true);
  // The clinic is a dropdown showing the chosen one (the first to start).
  expect(s.textIn('facility-select')).toBe('Sunrise Clinic');
  expect(s.byId('facility-2')).toBeUndefined(); // list closed

  await s.press('facility-select');
  expect(s.textIn('facility-1')).toBe('Sunrise Clinic\nPune'); // with its city
  expect(s.textIn('facility-2')).toBe('Lakeview Clinic');
  await s.press('facility-2');
  expect(getDoctors).toHaveBeenLastCalledWith(2);
  expect(s.byId('facility-2')).toBeUndefined(); // closed again
  expect(s.textIn('facility-select')).toBe('Lakeview Clinic');

  // Picking the clinic already chosen doesn't reload its doctors.
  const loads = getDoctors.mock.calls.length;
  await s.press('facility-select');
  await s.press('facility-2');
  expect(getDoctors.mock.calls.length).toBe(loads);

  await s.press('facility-select');
  await s.press('facility-1');
  expect(s.textIn('facility-select')).toBe('Sunrise Clinic');

  await s.press('patient-59');
  await s.press('tag-Fever');
  await s.press('confirm-booking');
  expect(bookAppointment.mock.calls[0][0]).toMatchObject({
    patientId: 59,
    facilityId: 1,
  });
});

test('load problems offer "Try again"; no profile means no booking', async () => {
  getMyProfile.mockRejectedValueOnce(
    new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
  );
  const s = await renderBooking();
  expect(s.textIn('account-error')).toMatch(/Can't reach the server\./);
  expect(s.byId('confirm-booking')).toBeUndefined();
  await s.press('account-error-retry');
  expect(s.byId('slot-09:30')).toBeDefined();

  getMyProfile.mockResolvedValue({ ...ME, profiles: [] });
  const empty = await renderBooking();
  expect(empty.textIn('cannot-book')).toMatch(/no patient profile yet/);
});

describe('time slots on a long OPD day', () => {
  /** A slot every 10 min, 09:00–19:50; the first two are already past. */
  const longDay = (date: string): DaySlots => {
    const slots: SlotDto[] = [];
    for (let m = 9 * 60; m < 20 * 60; m += 10) {
      const pad = (n: number) => String(n).padStart(2, '0');
      slots.push({
        time: `${pad(Math.floor(m / 60))}:${pad(m % 60)}`,
        state: m < 9 * 60 + 20 ? 'past' : 'open',
        label: '',
      });
    }
    return { date, hasOpd: true, sessions: sessions([0]), slots };
  };

  beforeEach(() => {
    getSlots.mockImplementation(async (_d: number, _f: number, date: string) =>
      date === '2026-10-15'
        ? longDay(date)
        : daySlots(date, ['open', 'open', 'open', 'open']),
    );
  });

  test('one part of the day at a time, 12 slots until "Show all"', async () => {
    const s = await renderBooking();
    // Free slots per part of the day; it opens on the selected slot's part.
    expect(s.textIn('period-morning')).toBe('Morning · 16');
    expect(s.textIn('period-afternoon')).toBe('Afternoon · 30');
    expect(s.textIn('period-evening')).toBe('Evening · 18');
    expect(s.byId('period-morning').props.accessibilityState.selected).toBe(
      true,
    );
    // Past slots hidden; the earliest free one is picked.
    expect(s.byId('slot-09:00')).toBeUndefined();
    expect(s.byId('slot-09:20').props.accessibilityState.selected).toBe(true);

    // 3 rows (09:20 … 11:10), the rest behind "Show all".
    expect(s.byId('slot-11:10')).toBeDefined();
    expect(s.byId('slot-11:20')).toBeUndefined();
    expect(s.textIn('slots-toggle')).toBe('Show all 16 slots');
    await s.press('slots-toggle');
    expect(s.byId('slot-11:50')).toBeDefined();
    expect(s.textIn('slots-toggle')).toBe('Show fewer');
    await s.press('slots-toggle');
    expect(s.byId('slot-11:50')).toBeUndefined();

    // The afternoon shows only its own slots, short again.
    await s.press('period-afternoon');
    expect(s.byId('slot-09:20')).toBeUndefined();
    expect(s.byId('slot-12:00')).toBeDefined();
    expect(s.byId('slot-13:50')).toBeDefined(); // 12th
    expect(s.byId('slot-14:00')).toBeUndefined();
    expect(s.textIn('slots-toggle')).toBe('Show all 30 slots');

    await s.press('slot-12:30');
    expect(s.summary()).toBe('Dr. Sarah Johnson · Today 15 · 12:30 PM');
  });
});

describe('search by doctor or clinic name', () => {
  const LAKEVIEW = {
    id: 2,
    name: 'Lakeview Clinic',
    city: null,
    address: null,
  };
  const LAKEVIEW_DOCTORS = [
    doctor({
      id: 8,
      fullName: 'Dr. Meera Iyer',
      departmentId: 5,
      departmentName: 'Dermatology',
      specialization: 'Dermatology',
      consultationFee: 700,
    }),
    doctor({ id: 9, fullName: 'Dr. Kiran Patil', specialization: null }),
  ];

  beforeEach(() => {
    getFacilities.mockResolvedValue([SUNRISE, LAKEVIEW]);
    getDoctors.mockImplementation(async (fid: number) =>
      fid === 2 ? LAKEVIEW_DOCTORS : DOCTORS,
    );
  });

  test('a doctor at another clinic: picking them opens their slots, booking as before', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    bookAppointment.mockResolvedValue({
      slotTime: '09:00',
      token: null,
      doctor: { fullName: 'Dr. Meera Iyer' },
    });
    const s = await renderBooking();
    expect(s.textIn('facility-select')).toBe('Sunrise Clinic');

    await s.type('booking-search', 'meera');
    // Every clinic's doctors are searched.
    expect(getDoctors).toHaveBeenCalledWith(1);
    expect(getDoctors).toHaveBeenCalledWith(2);
    expect(s.textIn('search-count')).toBe('1 result found');
    // The doctor, then the clinic where they see patients (tap it to book).
    expect(s.textIn('found-doctor-8')).toBe(
      'MI\nDr. Meera Iyer\nMBBS, MD · Dermatology\nBook at\nLakeview Clinic\nMon–Sat · In OPD',
    );
    expect(s.textIn('result-2-8')).toBe('Lakeview Clinic\nMon–Sat · In OPD');
    // The form steps aside while the results show.
    expect(s.byId('dept-1')).toBeUndefined();
    expect(s.byId('confirm-booking')).toBeUndefined();

    await s.press('result-2-8');
    expect(s.byId('booking-search').props.value).toBe(''); // search closed
    expect(s.textIn('facility-select')).toBe('Lakeview Clinic');
    expect(s.byId('dept-5').props.accessibilityState.selected).toBe(true);
    expect(s.byId('doctor-8').props.accessibilityState.checked).toBe(true);
    expect(getSlots).toHaveBeenCalledWith(8, 2, '2026-10-15');
    expect(s.summary()).toBe('Dr. Meera Iyer · Today 15 · 09:00 AM');

    await s.press('tag-Fever');
    await s.press('confirm-booking');
    expect(bookAppointment.mock.calls[0][0]).toMatchObject({
      facilityId: 2,
      doctorId: 8,
      date: '2026-10-15',
      slotTime: '09:00',
    });
    expect(alert.mock.calls[0][0]).toBe('Booking requested');
  });

  test("doctors' photos show in the list and in search; initials without one", async () => {
    const path = (id: number) =>
      `/public/staff-photos/${id}/${'c3'.repeat(16)}`;
    getDoctors.mockImplementation(async (fid: number) =>
      fid === 2
        ? [{ ...LAKEVIEW_DOCTORS[0], photoPath: path(8) }, LAKEVIEW_DOCTORS[1]]
        : [{ ...DOCTORS[0], photoPath: path(2) }, ...DOCTORS.slice(1)],
    );
    const s = await renderBooking();
    const photoIn = (testID: string) =>
      s.byId(testID).findAllByProps({ testID: 'avatar-photo' })[0]?.props
        .source;

    expect(photoIn('doctor-2')).toEqual({ uri: `${API_BASE_URL}${path(2)}` });
    expect(s.textIn('doctor-2')).toMatch(/^Dr\. Sarah Johnson\n/); // no initials
    expect(photoIn('doctor-4')).toBeUndefined();
    expect(s.textIn('doctor-4')).toMatch(/^RM\nDr\. Rajesh Mehta\n/);

    await s.type('booking-search', 'meera');
    expect(photoIn('found-doctor-8')).toEqual({
      uri: `${API_BASE_URL}${path(8)}`,
    });
    expect(s.textIn('found-doctor-8')).toMatch(/^Dr\. Meera Iyer\n/);
  });

  test("a doctor's experience shows on their card, in the list and in search", async () => {
    getDoctors.mockImplementation(async (fid: number) =>
      fid === 2
        ? [{ ...LAKEVIEW_DOCTORS[0], experienceYears: 1 }, LAKEVIEW_DOCTORS[1]]
        : [
            { ...DOCTORS[0], experienceYears: 12 },
            { ...DOCTORS[1], experienceYears: null }, // not given
            DOCTORS[2], // an older server: no field
          ],
    );
    const s = await renderBooking();

    expect(s.textIn('doctor-2')).toBe(
      'SJ\nDr. Sarah Johnson\nMBBS, MD · Internal Medicine\n12 years experience\nMon–Sat · In OPD',
    );
    expect(s.byId('experience-4')).toBeUndefined();
    expect(s.textIn('doctor-4')).not.toMatch(/experience/);
    expect(s.byId('experience-6')).toBeUndefined();

    await s.type('booking-search', 'meera');
    expect(s.textIn('found-doctor-8')).toBe(
      'MI\nDr. Meera Iyer\nMBBS, MD · Dermatology\n1 year experience\nBook at\nLakeview Clinic\nMon–Sat · In OPD',
    );
  });

  test('a doctor at two clinics shows once, with both clinics; tapping one books there', async () => {
    // Dr. Mehta also sees patients at Lakeview, on other days.
    const atLakeview = doctor({
      id: 4,
      fullName: 'Dr. Rajesh Mehta',
      specialization: null,
      opdDaysLabel: 'Tue, Thu',
      schedule: sessions([2, 4]),
    });
    getDoctors.mockImplementation(async (fid: number) =>
      fid === 2 ? [...LAKEVIEW_DOCTORS, atLakeview] : DOCTORS,
    );
    const s = await renderBooking();

    await s.type('booking-search', 'rajesh');
    expect(s.textIn('search-count')).toBe('1 result found');
    expect(s.allText().split('Dr. Rajesh Mehta').length - 1).toBe(1);
    // Each clinic with his days and today's status there.
    expect(s.textIn('found-doctor-4')).toBe(
      [
        'RM',
        'Dr. Rajesh Mehta',
        'MBBS, MD · General Medicine',
        'Book at one of 2 clinics',
        'Sunrise Clinic',
        'Pune',
        'Mon, Wed, Fri · Late 15 min',
        'Lakeview Clinic',
        'Tue, Thu · In OPD',
      ].join('\n'),
    );

    await s.press('result-2-4');
    expect(s.textIn('facility-select')).toBe('Lakeview Clinic');
    expect(s.byId('doctor-4').props.accessibilityState.checked).toBe(true);
    expect(getSlots).toHaveBeenCalledWith(4, 2, '2026-10-15');
    expect(s.summary()).toMatch(/^Dr\. Rajesh Mehta · /);
  });

  test("a clinic's name lists its doctors; no match says so; clearing keeps the picks", async () => {
    const s = await renderBooking();
    const before = s.summary();

    await s.type('booking-search', 'Lakeview');
    expect(s.textIn('search-count')).toBe('2 results found');
    expect(s.byId('result-2-8')).toBeDefined();
    expect(s.byId('result-2-9')).toBeDefined();

    // Clinic and department words together narrow it down.
    await s.type('booking-search', 'sunrise general');
    expect(s.textIn('search-count')).toBe('2 results found');
    expect(s.byId('result-1-2')).toBeDefined();
    expect(s.byId('result-1-4')).toBeDefined();
    // The doctor already chosen is marked.
    const stateOf = (testID: string) =>
      s.byId(testID).findAll(n => n.props.accessibilityState != null)[0].props
        .accessibilityState;
    expect(stateOf('result-1-2').selected).toBe(true);
    expect(stateOf('result-1-4').selected).toBe(false);

    await s.type('booking-search', 'xyz');
    expect(s.textIn('search-empty')).toMatch(
      /No doctor or clinic matches “xyz”/,
    );

    await s.press('clear-search');
    expect(s.summary()).toBe(before);
    expect(s.byId('confirm-booking')).toBeDefined();
  });

  test('a doctor at the clinic already open is chosen without reloading it', async () => {
    const s = await renderBooking();
    await s.type('booking-search', 'Dr. Rajesh');
    const loads = getDoctors.mock.calls.length;
    await s.press('result-1-4');
    expect(getDoctors.mock.calls.length).toBe(loads);
    expect(s.byId('doctor-4').props.accessibilityState.checked).toBe(true);
    expect(s.summary()).toMatch(/^Dr\. Rajesh Mehta · /);
  });

  test('if the search cannot load, it offers "Try again"', async () => {
    const s = await renderBooking();
    getDoctors.mockRejectedValueOnce(
      new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
    );
    await s.type('booking-search', 'sarah');
    expect(s.textIn('search-error')).toMatch(/Can't reach the server\./);
    await s.press('search-error-retry');
    expect(s.textIn('search-count')).toBe('1 result found');
  });

  test('pull to refresh during a search reloads the doctors', async () => {
    const s = await renderBooking();
    await s.type('booking-search', 'iyer');
    const loads = getDoctors.mock.calls.length;
    await s.pull();
    expect(getDoctors.mock.calls.length).toBeGreaterThan(loads + 1);
    expect(s.textIn('search-count')).toBe('1 result found');
  });

  test('matching: every word, names first, "Dr" and punctuation ignored', () => {
    const directory = [
      { facility: SUNRISE, doctors: DOCTORS },
      { facility: LAKEVIEW, doctors: LAKEVIEW_DOCTORS },
    ];
    const ids = (q: string) =>
      searchDoctors(directory, q).map(m => `${m.facility.id}-${m.doctor.id}`);
    expect(ids('')).toEqual([]);
    expect(ids('  ')).toEqual([]);
    expect(ids('SARAH')).toEqual(['1-2']);
    expect(ids('dr. sarah johnson')).toEqual(['1-2']);
    expect(ids('dr')).toHaveLength(5); // every doctor
    expect(ids('pune')).toEqual(['1-2', '1-4', '1-6']); // the clinic's city
    expect(ids('paediatrics')).toEqual(['1-6']);
    expect(ids('lake')).toEqual(['2-8', '2-9']); // part of a clinic name
    // A doctor named Iyer comes before the doctors of "Iyer Care".
    const named = [
      {
        facility: { ...LAKEVIEW, name: 'Iyer Care' },
        doctors: [DOCTORS[0]],
      },
      ...directory,
    ];
    expect(searchDoctors(named, 'iyer').map(m => m.doctor.id)).toEqual([8, 2]);
  });

  // Find by problem (disease) is turned off for now: the screen tests are
  // skipped until it's back (the matching itself is still tested below).
  describe('by problem', () => {
    const problemOf = (id: string) => HEALTH_PROBLEMS.find(p => p.id === id)!;
    const isSelected = (
      s: Awaited<ReturnType<typeof renderBooking>>,
      id: string,
    ) => s.byId(`problem-${id}`).props.accessibilityState.selected;

    test('turned off: no problem chips; a problem typed finds no doctors', async () => {
      const s = await renderBooking();
      expect(s.byId('problem-skin')).toBeUndefined();
      expect(s.byId('booking-search').props.placeholder).toBe(
        'Search doctor, clinic or area',
      );
      await s.type('booking-search', 'acne');
      expect(s.byId('search-empty')).toBeDefined();
      // Doctors are still found by their department.
      await s.type('booking-search', 'dermatology');
      expect(s.textIn('search-count')).toBe('1 result found');
    });

    test.skip('"Hair & skin" lists the skin doctors of every clinic; picking one books as before', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      bookAppointment.mockResolvedValue({
        slotTime: '09:00',
        token: null,
        doctor: { fullName: 'Dr. Meera Iyer' },
      });
      const s = await renderBooking();
      expect(HEALTH_PROBLEMS.map(p => s.textIn(`problem-${p.id}`))).toEqual([
        'Fever & cold',
        'Hair & skin',
        'Bones & joints',
        'Ear, nose & throat',
        'Child health',
        'Women’s health',
      ]);
      expect(s.byId('booking-search').props.placeholder).toBe(
        'Search doctor, clinic or area',
      );

      await s.press('problem-skin');
      expect(isSelected(s, 'skin')).toBe(true);
      expect(getDoctors).toHaveBeenCalledWith(2); // every clinic
      expect(s.textIn('search-count')).toBe('1 doctor for hair & skin');
      expect(s.textIn('result-2-8')).toBe(
        'MI\nDr. Meera Iyer\nMBBS, MD · Dermatology\nMon–Sat · In OPD\nLakeview Clinic',
      );
      // The form steps aside while the list shows.
      expect(s.byId('dept-1')).toBeUndefined();
      expect(s.byId('confirm-booking')).toBeUndefined();

      // Picking the doctor: the same as from the search.
      await s.press('result-2-8');
      expect(isSelected(s, 'skin')).toBe(false); // list closed
      expect(s.textIn('facility-select')).toBe('Lakeview Clinic');
      expect(s.byId('doctor-8').props.accessibilityState.checked).toBe(true);
      expect(s.summary()).toBe('Dr. Meera Iyer · Today 15 · 09:00 AM');

      await s.press('tag-Fever');
      await s.press('confirm-booking');
      expect(bookAppointment.mock.calls[0][0]).toMatchObject({
        facilityId: 2,
        doctorId: 8,
        date: '2026-10-15',
        slotTime: '09:00',
      });
      expect(alert.mock.calls[0][0]).toBe('Booking requested');
    });

    test.skip('typing narrows the list; none says so; tapping the chip again closes it', async () => {
      const s = await renderBooking();
      const before = s.summary();

      await s.press('problem-fever');
      expect(s.textIn('search-count')).toBe('3 doctors for fever & cold');
      ['result-1-2', 'result-1-4', 'result-2-9'].forEach(id =>
        expect(s.byId(id)).toBeDefined(),
      );
      expect(s.byId('result-1-6')).toBeUndefined(); // Paediatrics

      await s.type('booking-search', 'lake');
      expect(s.textIn('search-count')).toBe('1 doctor for fever & cold');
      expect(s.byId('result-2-9')).toBeDefined();
      await s.type('booking-search', 'xyz');
      expect(s.textIn('search-empty')).toMatch(
        /No doctor matches “xyz” for fever & cold/,
      );

      // Another problem replaces it; one with no doctors says so.
      await s.press('clear-search');
      await s.press('problem-ent');
      expect(isSelected(s, 'fever')).toBe(false);
      expect(s.textIn('search-empty')).toMatch(
        /No doctors for ear, nose & throat yet/,
      );

      await s.press('problem-ent');
      expect(isSelected(s, 'ent')).toBe(false);
      expect(s.summary()).toBe(before); // the picks are kept
      expect(s.byId('confirm-booking')).toBeDefined();
    });

    test.skip('a problem typed in the search finds its doctors too', async () => {
      const s = await renderBooking();
      await s.type('booking-search', 'acne');
      expect(s.textIn('search-count')).toBe('1 result found');
      expect(s.byId('result-2-8')).toBeDefined();

      await s.type('booking-search', 'kid fever');
      expect(s.textIn('search-count')).toBe('4 results found');
      expect(s.byId('result-1-6')).toBeDefined(); // Paediatrics
    });

    test('matching a problem: department, specialty or qualification', () => {
      const skin = problemOf('skin');
      const bones = problemOf('bones');
      const ent = problemOf('ent');
      const fever = problemOf('fever');
      expect(treats(LAKEVIEW_DOCTORS[0], skin)).toBe(true); // Dermatology
      expect(treats(DOCTORS[0], skin)).toBe(false);
      expect(treats(DOCTORS[0], fever)).toBe(true); // General Medicine
      const anil = doctor({ specialization: 'Sports medicine' });
      expect(treats(anil, bones)).toBe(true);
      const surgeon = doctor({
        departmentName: null,
        specialization: null,
        qualification: 'MBBS, MS (ENT)',
      });
      expect(treats(surgeon, ent)).toBe(true);
      expect(treats(surgeon, fever)).toBe(false);
      // "ENT" is a whole word; "Enteric" is not it.
      expect(treats(doctor({ departmentName: 'Enteric diseases' }), ent)).toBe(
        false,
      );

      const ids = (q: string) => problemsIn(q).map(p => p.id);
      expect(ids('knee pain')).toEqual(['bones']);
      expect(ids('kne')).toEqual(['bones']); // still typing
      expect(ids('ea')).toEqual([]); // too short to guess
      expect(ids('ear')).toEqual(['ent']);
      expect(ids('BP')).toEqual(['fever']);
      expect(ids('pimples on child')).toEqual(['skin', 'child']);
      expect(ids('sarah')).toEqual([]);

      const directory = [
        { facility: SUNRISE, doctors: DOCTORS },
        { facility: LAKEVIEW, doctors: LAKEVIEW_DOCTORS },
      ];
      const found = (q: string, id: string | null) =>
        findDoctors(directory, q, id ? problemOf(id) : null).map(
          m => m.doctor.id,
        );
      expect(found('', 'child')).toEqual([6]);
      expect(found('', 'fever')).toEqual([2, 4, 9]);
      expect(found('rajesh', 'fever')).toEqual([4]);
      expect(found('rajesh', 'skin')).toEqual([]);
      expect(found('sarah', null)).toEqual([2]); // just the search
      expect(found('', null)).toEqual([]);
    });
  });
});

describe('booking helpers', () => {
  test('slots by part of the day; past ones dropped', () => {
    expect(['09:00', '11:59', '12:00', '16:59', '17:00'].map(periodOf)).toEqual(
      ['morning', 'morning', 'afternoon', 'afternoon', 'evening'],
    );
    const slot = (time: string, state: SlotDto['state']) => ({
      time,
      state,
      label: '',
    });
    expect(
      slotsByPeriod([
        slot('09:00', 'past'),
        slot('11:30', 'open'),
        slot('12:00', 'full'),
        slot('12:15', 'few'),
        slot('18:00', 'open'),
      ]),
    ).toEqual([
      { period: 'morning', slots: [slot('11:30', 'open')], free: 1 },
      {
        period: 'afternoon',
        slots: [slot('12:00', 'full'), slot('12:15', 'few')],
        free: 1,
      },
      { period: 'evening', slots: [slot('18:00', 'open')], free: 1 },
    ]);
    expect(slotsByPeriod([slot('09:00', 'past')])).toEqual([]);
  });

  test('after fresh slots: same date and time while still free', () => {
    const mon = daySlots('2026-10-19', ['open', 'full', 'open', 'few']);
    expect(keepSlot(mon, '09:30')).toBe('09:30');
    expect(keepSlot(mon, '09:15')).toBe('09:00'); // taken: first free
    expect(keepSlot(mon, null)).toBe('09:00');
    expect(keepSlot(daySlots('2026-10-19', ['full']), '09:00')).toBeNull();

    const full = daySlots('2026-10-16', ['full', 'past']);
    expect(keepDayIndex([full, mon], '2026-10-19')).toBe(1);
    expect(keepDayIndex([mon, full], '2026-10-16')).toBe(0); // full: first free
    expect(keepDayIndex([full], '2026-10-16')).toBeNull();
  });

  test('next OPD days follow the weekly schedule', () => {
    const dates = nextOpdDates(sessions([1, 3]), new Date(2026, 9, 15), 3);
    expect(dates.map(toIsoDate)).toEqual([
      '2026-10-19',
      '2026-10-21',
      '2026-10-26',
    ]);
    expect(nextOpdDates([], new Date(2026, 9, 15))).toEqual([]);
  });

  test('captions, departments, reason and visit type', () => {
    expect(dayCaption(daySlots('d', ['open', 'few', 'full']))).toBe('2 left');
    expect(dayCaption(daySlots('d', ['full', 'past']))).toBe('Full');
    expect(dayCaption(daySlots('d', ['past', 'past']))).toBe('Closed');
    expect(departmentsOf(DOCTORS)).toEqual([
      { id: 1, name: 'General Medicine' },
      { id: 3, name: 'Paediatrics' },
    ]);
    expect(buildReason(['Fever', 'Cough & cold'], ' since 2 days ')).toBe(
      'Fever, Cough & cold — since 2 days',
    );
    expect(visitTypeFor(['Fever'])).toBe('new');
    expect(visitTypeFor(['Follow-up'])).toBe('follow_up');
  });

  test('search results by doctor: one per doctor, their clinics in order', () => {
    const lakeview = {
      id: 2,
      name: 'Lakeview Clinic',
      city: null,
      address: null,
    };
    const [sarah, rajesh] = DOCTORS;
    expect(
      byDoctor([
        { facility: SUNRISE, doctor: rajesh },
        { facility: SUNRISE, doctor: sarah },
        { facility: lakeview, doctor: rajesh },
      ]).map(r => [r.doctor.id, r.clinics.map(c => c.facility.id)]),
    ).toEqual([
      [4, [1, 2]],
      [2, [1]],
    ]);
    expect(byDoctor([])).toEqual([]);
  });

  test('experience on a doctor card', () => {
    expect(experienceShown(12)).toBe('12 years experience');
    expect(experienceShown(1)).toBe('1 year experience');
    expect(experienceShown(0)).toBe('Under 1 year experience');
    expect(experienceShown(null)).toBeNull();
    expect(experienceShown(undefined)).toBeNull();
  });
});
