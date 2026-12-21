/**
 * @format
 */

import React from 'react';
import { Alert, Platform } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { ApiError } from '../src/api/client';
import * as deskBookingApi from '../src/api/deskBooking';
import * as profileApi from '../src/api/profile';
import type { StaffMe } from '../src/api/profile';
import DeskBookingScreen from '../src/screens/assistant/DeskBookingScreen';
import {
  dayButtonLabel,
  doctorOptionsOf,
  patientNameError,
  searchDoctorOptions,
} from '../src/screens/assistant/deskBookingModel';
import { ASSISTANT_ME, NOW } from '../test-utils/fixtures';
import { flush, mount, pinDate, unmountAll } from '../test-utils/render';

jest.mock('../src/api/profile', () => ({
  ...jest.requireActual('../src/api/profile'),
  getMyProfile: jest.fn(),
}));
jest.mock('../src/api/deskBooking', () => ({
  getDoctorSlots: jest.fn(),
  patientsOnNumber: jest.fn(),
  quickBook: jest.fn(),
}));

const getMyProfile = profileApi.getMyProfile as jest.Mock;
const getDoctorSlots = deskBookingApi.getDoctorSlots as jest.Mock;
const patientsOnNumber = deskBookingApi.patientsOnNumber as jest.Mock;
const quickBook = deskBookingApi.quickBook as jest.Mock;
const androidOpen = DateTimePickerAndroid.open as jest.Mock;

// Wed 18 Nov 2026, 10:35 AM. Neha works at two clinics.
const TODAY = '2026-11-18';
const sarah = {
  id: 2,
  fullName: 'Dr. Sarah Johnson',
  departmentName: 'General Medicine',
  opdRoom: 'Room 103',
};
const ME: StaffMe = {
  ...ASSISTANT_ME,
  assistant: {
    desk: 'Desk 1',
    doctors: [sarah],
    facilities: [
      {
        id: 1,
        name: 'Sunrise Clinic',
        isPrimary: true,
        desk: 'Desk 1',
        doctors: [
          sarah,
          {
            id: 3,
            fullName: 'Dr. Rajesh Mehta',
            departmentName: 'Cardiology',
            opdRoom: 'Room 105',
          },
        ],
      },
      {
        id: 4,
        name: 'Navrangpura Clinic',
        isPrimary: false,
        desk: null,
        doctors: [
          { ...sarah, opdRoom: 'Room 2' },
          {
            id: 5,
            fullName: 'Dr. Akshay Rao',
            departmentName: 'Orthopaedics',
            opdRoom: 'Room 4',
          },
        ],
      },
    ],
  },
};

const slot = (time: string, state: string) => ({ time, state, label: time });
const dayOf = (date: string, over: object = {}) => ({
  date,
  hasOpd: true,
  sessions: [
    {
      weekday: 3,
      weekdayLabel: 'Wed',
      startTime: '10:00',
      endTime: '15:00',
      slotMinutes: 20,
    },
  ],
  slots: [
    slot('10:00', 'past'),
    slot('11:00', 'open'),
    slot('11:20', 'full'),
    slot('11:40', 'few'),
    slot('14:00', 'open'),
  ],
  ...over,
});

/** GET /patients/on-number entries. */
const ritu = {
  id: 41,
  patientCode: 'PT-21075',
  fullName: 'Ritu Bansal',
  ageGender: '31 F',
  registeredHere: true,
};
const aarav = {
  ...ritu,
  id: 42,
  patientCode: 'PT-21076',
  fullName: 'Aarav Bansal',
};

const booked = (over: object = {}) => ({
  appointment: {
    id: 120,
    opdDate: TODAY,
    slotTime: '11:00',
    slotLabel: '11:00 AM',
    token: { number: 12, label: 'P-12' },
    patient: { id: 41, fullName: 'Ritu Bansal', patientCode: 'PT-21075' },
  },
  patient: {
    id: 41,
    fullName: 'Ritu Bansal',
    phone: '+919876543210',
    isNew: false,
  },
  account: { created: false, needsPassword: false },
  ...over,
});

let alert: jest.SpyInstance;
const onBooked = jest.fn();
const onClose = jest.fn();

beforeEach(() => {
  pinDate(NOW);
  getMyProfile.mockReset().mockResolvedValue(ME);
  getDoctorSlots
    .mockReset()
    .mockImplementation(async (_id: number, date: string) => dayOf(date));
  patientsOnNumber.mockReset().mockResolvedValue([]);
  quickBook.mockReset();
  androidOpen.mockReset();
  onBooked.mockReset();
  onClose.mockReset();
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});

afterEach(async () => {
  await unmountAll();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const renderBooking = () =>
  mount(<DeskBookingScreen onClose={onClose} onBooked={onBooked} />);

/** Opens the popup for a slot and fills it in. */
async function fillPopup(
  s: Awaited<ReturnType<typeof renderBooking>>,
  time: string,
  mobile: string,
  name?: string,
) {
  await s.press(`slot-${time}`);
  await s.type('booking-mobile', mobile);
  await flush();
  if (name != null) {
    await s.type('booking-name', name);
  }
}

describe('picking a doctor, a day and a slot', () => {
  test("lists my doctors per clinic and shows the first one's free slots today", async () => {
    const s = await renderBooking();
    expect(s.ids(/^doctor-option-/)).toEqual([
      'doctor-option-1:2',
      'doctor-option-1:3',
      'doctor-option-4:2',
      'doctor-option-4:5',
    ]);
    expect(s.textIn('doctor-option-1:2')).toContain(
      'General Medicine · Room 103 · Sunrise Clinic',
    );
    expect(s.textIn('doctor-option-4:2')).toContain('Navrangpura Clinic');
    expect(s.byId('doctor-option-1:2').props.accessibilityState).toEqual({
      selected: true,
    });
    expect(getDoctorSlots).toHaveBeenCalledWith(2, TODAY, 1);

    // Past slots are hidden; full ones can't be picked.
    expect(s.exists('slot-10:00')).toBe(false);
    expect(s.isDisabled('slot-11:00')).toBe(false);
    expect(s.isDisabled('slot-11:20')).toBe(true);
    expect(s.allText()).toContain('Morning · 2 free');
    expect(s.allText()).toContain('Afternoon · 1 free');
    expect(s.textIn('day-2026-11-18')).toBe('Today');
    expect(s.textIn('day-2026-11-19')).toBe('Tomorrow');
    expect(s.textIn('day-2026-11-20')).toBe('Fri 20');
  });

  test('search by name, department or clinic; another doctor and day load their slots', async () => {
    const s = await renderBooking();
    await s.type('doctor-search', 'ortho');
    expect(s.ids(/^doctor-option-/)).toEqual(['doctor-option-4:5']);
    await s.type('doctor-search', 'navrangpura');
    expect(s.ids(/^doctor-option-/)).toEqual([
      'doctor-option-4:2',
      'doctor-option-4:5',
    ]);
    await s.type('doctor-search', 'xyz');
    expect(s.textIn('no-doctor-match')).toContain('No doctor matches "xyz"');

    await s.type('doctor-search', '');
    await s.press('doctor-option-4:5');
    expect(getDoctorSlots).toHaveBeenLastCalledWith(5, TODAY, 4);
    await s.press('day-2026-11-19');
    expect(getDoctorSlots).toHaveBeenLastCalledWith(5, '2026-11-19', 4);
  });

  test('a day without OPD, or with no slots left, says so', async () => {
    getDoctorSlots.mockImplementation(async (_id: number, date: string) =>
      date === TODAY
        ? dayOf(date, { slots: [slot('10:00', 'past')] })
        : dayOf(date, { hasOpd: false, sessions: [], slots: [] }),
    );
    const s = await renderBooking();
    expect(s.exists('no-slots-left')).toBe(true);
    await s.press('day-2026-11-19');
    expect(s.textIn('no-opd')).toContain('No OPD on this day');
  });

  test('Android: Other date opens the calendar (up to 90 days); the picked day loads', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const s = await renderBooking();
    await s.press('pick-date');
    expect(androidOpen).toHaveBeenCalledTimes(1);
    const options = androidOpen.mock.calls[0][0];
    expect(options.minimumDate).toEqual(new Date(2026, 10, 18));
    expect(options.maximumDate).toEqual(new Date(2027, 1, 16));
    await ReactTestRenderer.act(async () => {
      options.onChange({ type: 'set' }, new Date(2026, 11, 1));
    });
    await flush();
    expect(getDoctorSlots).toHaveBeenLastCalledWith(2, '2026-12-01', 1);
    expect(s.textIn('day-2026-12-01')).toBe('Tue, 1 Dec');
  });

  test('slots that fail to load can be tried again', async () => {
    getDoctorSlots.mockRejectedValueOnce(
      new ApiError('Server is busy', 503, 'BUSY'),
    );
    const s = await renderBooking();
    expect(s.textIn('slots-error')).toContain('Server is busy');
    await s.press('slots-retry');
    expect(s.exists('slot-11:00')).toBe(true);
  });

  test('no doctors assigned yet', async () => {
    getMyProfile.mockResolvedValue({
      ...ASSISTANT_ME,
      assistant: { desk: null, doctors: [], facilities: [] },
    });
    const s = await renderBooking();
    expect(s.textIn('no-doctors')).toContain('No doctors are assigned to you');
  });
});

describe('the booking popup: mobile number + name', () => {
  test('registered patient: names on the number are offered; tapping one books them', async () => {
    patientsOnNumber.mockResolvedValue([ritu, aarav]);
    quickBook.mockResolvedValue({
      data: booked(),
      message: 'Token P-12 booked for Ritu Bansal at 11:00 AM',
    });
    const s = await renderBooking();
    await fillPopup(s, '11:00', '+91 98765 43210');
    expect(s.textIn('patient-sheet')).toContain('Book 11:00 AM');
    expect(s.textIn('patient-sheet')).toContain(
      'Dr. Sarah Johnson · Wed, 18 Nov · Room 103',
    );
    expect(s.byId('booking-mobile').props.value).toBe('9876543210');
    expect(patientsOnNumber).toHaveBeenCalledWith('9876543210', 1);
    expect(s.textIn('registered-on-number')).toContain('Aarav Bansal');

    await s.press('match-PT-21075');
    expect(s.byId('booking-name').props.value).toBe('Ritu Bansal');
    expect(s.textIn('patient-registered')).toContain('PT-21075');

    getDoctorSlots.mockClear();
    await s.press('confirm-booking');
    expect(quickBook).toHaveBeenCalledWith({
      facilityId: 1,
      doctorId: 2,
      date: TODAY,
      slotTime: '11:00',
      phone: '9876543210',
      fullName: 'Ritu Bansal',
    });
    expect(alert).toHaveBeenCalledTimes(1);
    const [title, body] = alert.mock.calls[0];
    expect(title).toBe('Appointment booked');
    expect(body).toContain('Token P-12 booked for Ritu Bansal at 11:00 AM');
    expect(body).toContain('Dr. Sarah Johnson · Wed, 18 Nov');
    expect(body).not.toContain('password');
    expect(s.exists('patient-sheet')).toBe(false);
    expect(getDoctorSlots).toHaveBeenCalledWith(2, TODAY, 1); // fresh slots
    expect(onBooked).toHaveBeenCalledTimes(1);
  });

  test('new patient: registered with the number and name; told they set a password at first sign-in', async () => {
    quickBook.mockResolvedValue({
      data: booked({
        patient: {
          id: 77,
          fullName: 'Kavya Rao',
          phone: '+919555577701',
          isNew: true,
        },
        account: { created: true, needsPassword: true },
      }),
      message:
        'Token P-13 booked for Kavya Rao (new patient registered) at 11:40 AM',
    });
    const s = await renderBooking();
    await fillPopup(s, '11:40', '9555577701', '  Kavya   Rao ');
    expect(s.exists('registered-on-number')).toBe(false);
    expect(s.textIn('patient-new')).toContain('New patient');

    await s.press('confirm-booking');
    expect(quickBook.mock.calls[0][0]).toMatchObject({
      slotTime: '11:40',
      phone: '9555577701',
      fullName: 'Kavya Rao',
    });
    const body = alert.mock.calls[0][1];
    expect(body).toContain('(new patient registered)');
    expect(body).toContain(
      'set their own password the first time they sign in',
    );
  });

  test("the whole number typed: its patient's name fills in, and stays editable", async () => {
    patientsOnNumber.mockResolvedValue([ritu, aarav]); // account holder first
    quickBook.mockResolvedValue({ data: booked(), message: 'Booked' });
    const s = await renderBooking();
    await s.press('slot-11:00');
    await s.type('booking-mobile', '98765');
    await flush();
    expect(s.byId('booking-name').props.value).toBe(''); // not a full number yet

    await s.type('booking-mobile', '9876543210');
    await flush();
    expect(s.byId('booking-name').props.value).toBe('Ritu Bansal');
    expect(s.textIn('patient-registered')).toBe(
      'Registered patient · PT-21075. Booked straight away.',
    );
    expect(s.exists('error-name')).toBe(false);
    // Someone else on the number: one tap.
    await s.press('match-PT-21076');
    expect(s.byId('booking-name').props.value).toBe('Aarav Bansal');

    // Editable: a corrected / different name is booked as typed.
    await s.type('booking-name', 'Aarav K Bansal');
    expect(s.textIn('patient-new')).toContain('New patient');
    await s.press('confirm-booking');
    expect(quickBook.mock.calls[0][0]).toMatchObject({
      phone: '9876543210',
      fullName: 'Aarav K Bansal',
    });
  });

  test('someone who never came to this clinic (e.g. signed up in the app) is found too', async () => {
    const meena = {
      id: 51,
      patientCode: 'PT-21090',
      fullName: 'Meena Joshi',
      ageGender: '41 F',
      registeredHere: false,
    };
    patientsOnNumber.mockResolvedValue([meena]);
    quickBook.mockResolvedValue({ data: booked(), message: 'Booked' });
    const s = await renderBooking();
    await fillPopup(s, '11:00', '9566700001');
    expect(s.byId('booking-name').props.value).toBe('Meena Joshi');
    expect(s.textIn('patient-registered')).toBe(
      'Registered patient · PT-21090 · new to this clinic. Booked straight away.',
    );
    await s.press('confirm-booking');
    expect(quickBook.mock.calls[0][0]).toMatchObject({
      phone: '9566700001',
      fullName: 'Meena Joshi',
    });
  });

  test('a typed name is kept; a filled-in name goes when the number changes', async () => {
    patientsOnNumber.mockImplementation(async (mobile: string) =>
      mobile === '9876543210' ? [ritu] : [],
    );
    const s = await renderBooking();
    await s.press('slot-11:00');

    // Name typed first: the lookup doesn't replace it.
    await s.type('booking-name', 'Kavya Rao');
    await s.type('booking-mobile', '9876543210');
    await flush();
    expect(s.byId('booking-name').props.value).toBe('Kavya Rao');
    expect(s.exists('registered-on-number')).toBe(true); // still offered

    // Cleared, it fills in; a wrong digit then takes the name away with it.
    await s.type('booking-name', '');
    await s.type('booking-mobile', '9876543219');
    await flush();
    await s.type('booking-mobile', '9876543210');
    await flush();
    expect(s.byId('booking-name').props.value).toBe('Ritu Bansal');
    await s.type('booking-mobile', '987654321');
    expect(s.byId('booking-name').props.value).toBe('');
    await s.type('booking-mobile', '9555577701'); // no one on it
    await flush();
    expect(s.byId('booking-name').props.value).toBe('');
  });

  test('a doctor at another clinic is booked at that clinic', async () => {
    quickBook.mockResolvedValue({ data: booked(), message: 'Booked' });
    const s = await renderBooking();
    await s.press('doctor-option-4:5');
    await fillPopup(s, '14:00', '9876543210', 'Ritu Bansal');
    expect(patientsOnNumber).toHaveBeenCalledWith('9876543210', 4);
    await s.press('confirm-booking');
    expect(quickBook.mock.calls[0][0]).toMatchObject({
      facilityId: 4,
      doctorId: 5,
      slotTime: '14:00',
    });
  });

  test('Android: the popup moves up above the keyboard; its fields scroll, the buttons stay', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const s = await renderBooking();
    await s.press('slot-11:00');
    // Edge-to-edge Android doesn't resize the popup itself: it pads.
    expect(s.byId('patient-sheet-keyboard').props.behavior).toBe('padding');
    const fields = s.byId('patient-sheet-fields');
    expect(fields.findAllByProps({ testID: 'booking-mobile' })).not.toEqual(
      [],
    );
    expect(fields.findAllByProps({ testID: 'booking-name' })).not.toEqual([]);
    expect(fields.props.keyboardShouldPersistTaps).toBe('handled');
    // Book / Cancel are outside the scrolling part, always in view.
    expect(fields.findAllByProps({ testID: 'confirm-booking' })).toEqual([]);
    expect(s.byId('confirm-booking')).toBeDefined();
  });

  test('checks the mobile number and the name first', async () => {
    const s = await renderBooking();
    await s.press('slot-11:00');
    await s.press('confirm-booking');
    expect(s.textIn('error-mobile')).toBe("Enter the patient's mobile number.");
    expect(s.textIn('error-name')).toBe("Enter the patient's name.");

    await s.type('booking-mobile', '12345');
    await s.type('booking-name', 'R');
    await s.press('confirm-booking');
    expect(s.textIn('error-mobile')).toContain('valid Indian mobile number');
    expect(s.textIn('error-name')).toContain('at least 2 characters');
    expect(patientsOnNumber).not.toHaveBeenCalled(); // not a full number
    expect(quickBook).not.toHaveBeenCalled();
  });

  test('slot taken meanwhile: the popup closes, says so and shows fresh slots', async () => {
    quickBook.mockRejectedValue(
      new ApiError('This slot was just booked', 409, 'SLOT_FULL'),
    );
    const s = await renderBooking();
    await fillPopup(s, '11:00', '9876543210', 'Ritu Bansal');
    getDoctorSlots.mockClear();
    await s.press('confirm-booking');
    expect(alert).toHaveBeenCalledWith(
      'Pick another slot',
      'This slot was just booked',
    );
    expect(s.exists('patient-sheet')).toBe(false);
    expect(getDoctorSlots).toHaveBeenCalledWith(2, TODAY, 1);
    expect(onBooked).not.toHaveBeenCalled();
  });

  test('other problems stay in the popup (e.g. already booked with this doctor that day)', async () => {
    quickBook.mockRejectedValue(
      new ApiError(
        'Ritu Bansal already has an appointment with this doctor on this day',
        409,
        'DUPLICATE_APPOINTMENT',
      ),
    );
    const s = await renderBooking();
    await fillPopup(s, '11:00', '9876543210', 'Ritu Bansal');
    await s.press('confirm-booking');
    expect(s.textIn('booking-error')).toContain('already has an appointment');
    expect(s.exists('patient-sheet')).toBe(true);
    expect(alert).not.toHaveBeenCalled();

    await s.press('cancel-booking');
    expect(s.exists('patient-sheet')).toBe(false);
  });

  test('back closes the screen', async () => {
    const s = await renderBooking();
    await s.press('close-booking');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('deskBookingModel', () => {
  test('older servers without clinics: the doctors at my clinic', () => {
    expect(doctorOptionsOf(ASSISTANT_ME).map(o => o.key)).toEqual([
      '1:2',
      '1:3',
    ]);
    expect(doctorOptionsOf(ASSISTANT_ME)[0]).toMatchObject({
      clinicName: 'Sunrise Clinic',
      department: null,
      room: null,
    });
  });

  test('search ignores case and spaces around the text', () => {
    const options = doctorOptionsOf(ME);
    expect(searchDoctorOptions(options, '  CARDIO ').map(o => o.key)).toEqual([
      '1:3',
    ]);
    expect(searchDoctorOptions(options, '')).toHaveLength(4);
  });

  test('day buttons and name checks', () => {
    const today = new Date(2026, 10, 18);
    expect(dayButtonLabel(new Date(2026, 10, 22), today)).toBe('Sun 22');
    expect(patientNameError('   ')).toBe("Enter the patient's name.");
    expect(patientNameError('Al')).toBeUndefined();
    expect(patientNameError('x'.repeat(121))).toContain('at most 120');
  });
});
