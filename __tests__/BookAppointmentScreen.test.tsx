/**
 * @format
 */

import React from 'react';
import { Alert, Text } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as bookingApi from '../src/api/booking';
import type { DaySlots, PortalDoctor, SlotDto } from '../src/api/booking';
import { ApiError } from '../src/api/client';
import * as profileApi from '../src/api/profile';
import BookAppointmentScreen from '../src/screens/patient/BookAppointmentScreen';
import {
  buildReason,
  dayCaption,
  departmentsOf,
  keepDayIndex,
  keepSlot,
  nextOpdDates,
  periodOf,
  slotsByPeriod,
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
});

afterEach(() => {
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
});
