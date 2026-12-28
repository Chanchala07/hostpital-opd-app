/**
 * @format
 */

import React from 'react';
import { Alert, Text, type AlertButton } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiError } from '../src/api/client';
import * as staffApi from '../src/api/staff';
import * as photoApi from '../src/api/staffPhotos';
import * as camera from '../src/utils/camera';
import AddStaffScreen from '../src/screens/doctor/AddStaffScreen';

jest.mock('../src/api/staff', () => ({
  getStaffFormOptions: jest.fn(),
  createStaff: jest.fn(),
}));

jest.mock('../src/api/staffPhotos', () => ({
  ...jest.requireActual('../src/api/staffPhotos'),
  uploadStaffPhoto: jest.fn(),
}));
jest.mock('../src/utils/camera', () => ({
  ...jest.requireActual('../src/utils/camera'),
  takePhoto: jest.fn(),
  choosePhoto: jest.fn(),
}));

const getOptions = staffApi.getStaffFormOptions as jest.Mock;
const createStaff = staffApi.createStaff as jest.Mock;
const uploadStaffPhoto = photoApi.uploadStaffPhoto as jest.Mock;
const takePhoto = camera.takePhoto as jest.Mock;
const choosePhoto = camera.choosePhoto as jest.Mock;

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const OPTIONS: staffApi.StaffFormOptions = {
  facility: { id: 1, name: 'Sunrise Clinic', facilityCode: 'FAC-001' },
  departments: [
    { id: 1, name: 'General Medicine' },
    { id: 3, name: 'Paediatrics' },
  ],
  desks: ['Desk 1', 'Desk 2', 'Desk 3'],
  doctors: [
    {
      id: 2,
      fullName: 'Dr. Sarah Johnson',
      departmentName: 'General Medicine',
      opdRoom: 'Room 103',
    },
    {
      id: 4,
      fullName: 'Dr. Rajesh Mehta',
      departmentName: 'General Medicine',
      opdRoom: 'Room 105',
    },
  ],
  suggestedEmployeeId: 'EMP-1108',
  defaultSchedule: {
    startTime: '09:00',
    endTime: '13:00',
    slotMinutes: 15,
    weekdays: [1, 2, 3, 4, 5],
  },
};

const CREATED = {
  staff: { id: 9, fullName: 'Dr. Meera Shah', role: 'doctor' },
  invite: null, // a default password was given: nothing is sent
};

beforeEach(() => {
  getOptions.mockReset().mockResolvedValue(OPTIONS);
  createStaff.mockReset().mockResolvedValue(CREATED);
  uploadStaffPhoto
    .mockReset()
    .mockResolvedValue({ photoPath: '/public/staff-photos/9/abc' });
  takePhoto.mockReset();
  choosePhoto.mockReset();
});

async function renderScreen() {
  const onClose = jest.fn();
  const onSaved = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <AddStaffScreen onClose={onClose} onSaved={onSaved} />
      </SafeAreaProvider>,
    );
  });
  const allText = () =>
    renderer.root
      .findAllByType(Text)
      .map(t =>
        ([] as unknown[])
          .concat(t.props.children)
          .filter(c => typeof c === 'string' || typeof c === 'number')
          .join(''),
      )
      .join('\n');
  const byId = (testID: string) => renderer.root.findAllByProps({ testID })[0];
  const exists = (testID: string) => byId(testID) !== undefined;
  const press = (testID: string) =>
    ReactTestRenderer.act(async () => {
      byId(testID).props.onPress();
    });
  const type = (testID: string, text: string) =>
    ReactTestRenderer.act(async () => {
      byId(testID).props.onChangeText(text);
    });
  const toggle = (testID: string, value: boolean) =>
    ReactTestRenderer.act(async () => {
      byId(testID).props.onValueChange(value);
    });
  /** Opens a dropdown and picks an option. */
  const pick = async (field: string, value: string | number) => {
    await press(field);
    await press(`option-${value}`);
  };
  const errorOf = (key: string) => byId(`error-${key}`)?.props.children;
  /** Screen-reader label of the element with this testID. */
  const a11y = (testID: string) =>
    renderer.root.findAll(
      n =>
        n.props.testID === testID &&
        typeof n.props.accessibilityLabel === 'string',
    )[0]?.props.accessibilityLabel;
  return {
    onClose,
    onSaved,
    allText,
    byId,
    exists,
    press,
    type,
    toggle,
    pick,
    errorOf,
    a11y,
  };
}

type Screen = Awaited<ReturnType<typeof renderScreen>>;

async function fillPerson(s: Screen, name: string) {
  await s.type('staff-name', name);
  await s.type('staff-phone', '98123 45678');
  await s.type('staff-email', 'Meera.Shah@Sunrise.example');
  await s.type('staff-password', 'Meera@26');
}

/** A doctor that can be saved. */
async function fillDoctor(s: Screen) {
  await fillPerson(s, 'Dr. Meera Shah');
  await s.type('specialization', 'Paediatrics');
  await s.type('qualification', 'MBBS, MD (Paediatrics)');
  await s.type('registration-no', 'MMC-2015-77120');
  await s.pick('department', 3);
  await s.type('fee', '500');
}

const PHOTO = { uri: 'file:///cache/meera.jpg', base64: 'bWVlcmE=' };

/** "Add photo", then a button of the choice; returns the alerts after it. */
async function choosePhotoFrom(s: Screen, button: string) {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  try {
    await s.press('profile-photo-add');
    expect(alert.mock.calls[0][0]).toBe('Profile photo');
    const buttons = alert.mock.calls[0][2] as AlertButton[];
    expect(buttons.map(b => b.text)).toEqual([
      'Take photo',
      'Choose from gallery',
      'Cancel',
    ]);
    await ReactTestRenderer.act(async () => {
      await buttons.find(b => b.text === button)?.onPress?.();
    });
    return alert.mock.calls.slice(1);
  } finally {
    alert.mockRestore();
  }
}

test('loads the facility options; doctor form with the default timetable', async () => {
  const s = await renderScreen();
  expect(s.allText()).toMatch(
    /Add staff member\nSunrise Clinic\nDoctor\nAssistant/,
  );
  expect(s.allText()).toMatch(
    /Clinic details[\s\S]*Department[\s\S]*OPD room[\s\S]*Fee \(₹\)/,
  );
  // Sun closed, Mon–Fri open 9 AM – 1 PM, 15 min slots, Sat closed.
  expect(s.byId('day-open-0').props.value).toBe(false);
  expect(s.byId('day-open-1').props.value).toBe(true);
  expect(s.byId('day-open-6').props.value).toBe(false);
  expect(s.a11y('start-1')).toBe('Start 09:00 AM');
  expect(s.a11y('end-1')).toBe('End 01:00 PM');
  expect(s.a11y('slot-1')).toBe('Slot 15 min');
  expect(s.exists('start-0')).toBe(false);
});

test('checks every doctor field before saving', async () => {
  const s = await renderScreen();
  await s.press('submit-staff');
  expect(createStaff).not.toHaveBeenCalled();
  expect(s.errorOf('email')).toBeUndefined(); // optional
  for (const key of [
    'fullName',
    'phone',
    'password',
    'specialization',
    'qualification',
    'registrationNo',
    'departmentId',
    'fee',
  ]) {
    expect(s.errorOf(key)).toBeTruthy();
  }
  expect(s.errorOf('opdRoom')).toBeUndefined(); // optional

  await s.pick('end-1', '09:00');
  expect(s.errorOf('schedule-1')).toBe('End time must be after start time.');

  for (const day of [1, 2, 3, 4, 5]) {
    await s.toggle(`day-open-${day}`, false);
  }
  expect(s.byId('error-schedule').props.children).toBe(
    'Open at least one OPD day.',
  );
});

test('adds a doctor with clinic details and a Mon–Sat schedule', async () => {
  const s = await renderScreen();
  await fillPerson(s, 'Dr. Meera  Shah');
  await s.type('specialization', 'Paediatrics');
  await s.type('qualification', 'MBBS, MD (Paediatrics)');
  await s.type('registration-no', 'MMC-2015-77120');
  await s.type('experience', '12 yrs'); // digits only
  expect(s.byId('experience').props.value).toBe('12');
  await s.pick('department', 3);
  await s.type('opd-room', 'Room 112');
  await s.type('fee', '₹ 500');

  // Mon: 20-minute slots, copied to every open day; then open Saturday mornings.
  await s.pick('slot-1', 20);
  await s.press('copy-monday');
  await s.toggle('day-open-6', true);
  await s.pick('end-6', '12:00');

  await s.press('submit-staff');
  expect(createStaff).toHaveBeenCalledWith({
    role: 'doctor',
    fullName: 'Dr. Meera Shah',
    phone: '9812345678',
    email: 'meera.shah@sunrise.example',
    password: 'Meera@26',
    doctor: {
      specialization: 'Paediatrics',
      qualification: 'MBBS, MD (Paediatrics)',
      registrationNo: 'MMC-2015-77120',
      experienceYears: 12,
      departmentId: 3,
      opdRoom: 'Room 112',
      consultationFee: 500,
      schedule: [1, 2, 3, 4, 5]
        .map(weekday => ({
          weekday,
          startTime: '09:00',
          endTime: '13:00',
          slotMinutes: 20,
        }))
        .concat({
          weekday: 6,
          startTime: '09:00',
          endTime: '12:00',
          slotMinutes: 15,
        }),
    },
  });
  expect(s.onSaved).toHaveBeenCalledWith(CREATED, 'doctor', false);
  expect(uploadStaffPhoto).not.toHaveBeenCalled(); // no photo was added
});

test('the OPD room is optional: a doctor saved without one does not send it', async () => {
  const s = await renderScreen();
  await fillPerson(s, 'Dr. Meera Shah');
  await s.type('specialization', 'Paediatrics');
  await s.type('qualification', 'MBBS, MD (Paediatrics)');
  await s.type('registration-no', 'MMC-2015-77120');
  await s.pick('department', 3);
  await s.type('opd-room', '   ');
  await s.type('fee', '500');

  await s.press('submit-staff');
  expect(s.errorOf('opdRoom')).toBeUndefined();
  expect(createStaff).toHaveBeenCalledTimes(1);
  const { doctor } = createStaff.mock.calls[0][0];
  expect(doctor).toMatchObject({ departmentId: 3, consultationFee: 500 });
  expect(doctor).not.toHaveProperty('opdRoom');
  expect(doctor).not.toHaveProperty('experienceYears'); // optional too
  expect(s.onSaved).toHaveBeenCalledWith(CREATED, 'doctor', false);
});

test('experience is whole years up to 70', async () => {
  const s = await renderScreen();
  await fillPerson(s, 'Dr. Meera Shah');
  await s.type('specialization', 'Paediatrics');
  await s.type('qualification', 'MBBS, MD (Paediatrics)');
  await s.type('registration-no', 'MMC-2015-77120');
  await s.pick('department', 3);
  await s.type('fee', '500');
  await s.type('experience', '75');

  await s.press('submit-staff');
  expect(s.errorOf('experience')).toBe('Experience must be at most 70 years.');
  expect(createStaff).not.toHaveBeenCalled();

  await s.type('experience', '0'); // just qualified
  await s.press('submit-staff');
  expect(createStaff.mock.calls[0][0].doctor.experienceYears).toBe(0);
});

test('adds an assistant with a desk and assigned doctors', async () => {
  const s = await renderScreen();
  await s.press('role-assistant');
  expect(s.exists('specialization')).toBe(false);
  expect(s.exists('day-open-1')).toBe(false);
  expect(s.allText()).toMatch(
    /Desk[\s\S]*Assigned doctors[\s\S]*Dr\. Sarah Johnson\nGeneral Medicine · Room 103/,
  );

  await fillPerson(s, 'Pooja Rane');
  await s.press('submit-staff');
  expect(s.errorOf('desk')).toBe('Choose a desk.');
  expect(s.errorOf('doctorIds')).toBe('Assign at least one doctor.');

  await s.pick('desk', 'Desk 2');
  await s.press('assign-doctor-2');
  await s.press('assign-doctor-4');
  await s.press('assign-doctor-4'); // unticked again
  await s.press('submit-staff');
  expect(createStaff).toHaveBeenCalledWith({
    role: 'assistant',
    fullName: 'Pooja Rane',
    phone: '9812345678',
    email: 'meera.shah@sunrise.example',
    password: 'Meera@26',
    assistant: { desk: 'Desk 2', doctorIds: [2] },
  });
  expect(s.onSaved).toHaveBeenCalledWith(CREATED, 'assistant', false);
});

test('a doctor added with a profile photo: saved first, then the photo is uploaded', async () => {
  takePhoto.mockResolvedValue(PHOTO);
  const s = await renderScreen();
  expect(s.allText()).toMatch(
    /Profile photo\nOptional\. Patients see it when they book\.\nAdd photo/,
  );
  expect(s.exists('profile-photo-image')).toBe(false);
  expect(s.exists('profile-photo-remove')).toBe(false);

  await fillDoctor(s);
  await choosePhotoFrom(s, 'Take photo');
  expect(takePhoto).toHaveBeenCalledWith({
    maxSide: camera.PROFILE_PHOTO_SIDE,
  });
  expect(s.byId('profile-photo-image').props.source).toEqual({
    uri: PHOTO.uri,
  });
  expect(s.allText()).toMatch(/Change photo\nRemove/);

  await s.press('submit-staff');
  expect(createStaff).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(createStaff.mock.calls[0][0])).not.toMatch(/bWVlcmE/);
  expect(uploadStaffPhoto).toHaveBeenCalledWith(9, PHOTO.base64); // the new doctor's id
  expect(createStaff.mock.invocationCallOrder[0]).toBeLessThan(
    uploadStaffPhoto.mock.invocationCallOrder[0],
  );
  expect(s.onSaved).toHaveBeenCalledWith(CREATED, 'doctor', false);
});

test('if the photo upload fails, the assistant is still added (once) and it is reported', async () => {
  choosePhoto.mockResolvedValue(PHOTO);
  uploadStaffPhoto.mockRejectedValue(new Error('Network error'));
  const s = await renderScreen();
  await s.press('role-assistant');
  expect(s.allText()).toMatch(
    /Profile photo\nOptional\. Shown on their profile\./,
  );

  await fillPerson(s, 'Pooja Rane');
  await s.pick('desk', 'Desk 2');
  await s.press('assign-doctor-2');
  await choosePhotoFrom(s, 'Choose from gallery');
  expect(choosePhoto).toHaveBeenCalledWith({
    maxSide: camera.PROFILE_PHOTO_SIDE,
  });

  await s.press('submit-staff');
  expect(createStaff).toHaveBeenCalledTimes(1);
  expect(uploadStaffPhoto).toHaveBeenCalledWith(9, PHOTO.base64);
  expect(s.onSaved).toHaveBeenCalledWith(CREATED, 'assistant', true);
  expect(s.allText()).not.toMatch(/Network error/);
});

test('the photo is optional: backing out keeps none, and a picked one can be removed', async () => {
  takePhoto
    .mockResolvedValueOnce(null) // backed out of the camera
    .mockRejectedValueOnce(new camera.CameraError('Camera is not available.'))
    .mockResolvedValueOnce(PHOTO);
  const s = await renderScreen();
  expect(await choosePhotoFrom(s, 'Take photo')).toEqual([]);
  expect(s.exists('profile-photo-image')).toBe(false);

  expect(await choosePhotoFrom(s, 'Take photo')).toEqual([
    ['Camera', 'Camera is not available.'],
  ]);
  expect(s.exists('profile-photo-image')).toBe(false);

  await choosePhotoFrom(s, 'Take photo');
  expect(s.exists('profile-photo-image')).toBe(true);
  await s.press('profile-photo-remove');
  expect(s.exists('profile-photo-image')).toBe(false);

  await fillDoctor(s);
  await s.press('submit-staff');
  expect(uploadStaffPhoto).not.toHaveBeenCalled();
  expect(s.onSaved).toHaveBeenCalledWith(CREATED, 'doctor', false);
});

test('email is optional: left out when empty, checked when given', async () => {
  const s = await renderScreen();
  await s.press('role-assistant');
  await s.type('staff-name', 'Pooja Rane');
  await s.type('staff-phone', '98123 45678');
  await s.type('staff-password', 'pooja1');
  await s.pick('desk', 'Desk 1');
  await s.press('assign-doctor-2');

  await s.type('staff-email', 'pooja@');
  await s.press('submit-staff');
  expect(s.errorOf('email')).toBe(
    'Check the email address, or leave it empty.',
  );
  expect(createStaff).not.toHaveBeenCalled();

  await s.type('staff-email', '  ');
  await s.press('submit-staff');
  expect(createStaff).toHaveBeenCalledWith({
    role: 'assistant',
    fullName: 'Pooja Rane',
    phone: '9812345678',
    password: 'pooja1',
    assistant: { desk: 'Desk 1', doctorIds: [2] },
  });
});

test('the default password must be 5 to 16 characters and can be shown', async () => {
  const s = await renderScreen();
  await s.press('role-assistant');
  await s.type('staff-name', 'Pooja Rane');
  await s.type('staff-phone', '98123 45678');
  await s.pick('desk', 'Desk 1');
  await s.press('assign-doctor-2');

  await s.press('submit-staff');
  expect(s.errorOf('password')).toBe('Set a password for them.');
  await s.type('staff-password', '1234');
  await s.press('submit-staff');
  expect(s.errorOf('password')).toBe('Password must be 5 to 16 characters.');
  expect(createStaff).not.toHaveBeenCalled();

  // Hidden while typing; the eye shows it.
  expect(s.byId('staff-password').props.secureTextEntry).toBe(true);
  await s.press('toggle-staff-password');
  expect(s.byId('staff-password').props.secureTextEntry).toBe(false);
  expect(s.byId('staff-password').props.maxLength).toBe(16);
  // Pasting more than 16 characters keeps the first 16.
  await s.type('staff-password', '12345678901234567890');
  expect(s.byId('staff-password').props.value).toBe('1234567890123456');

  await s.type('staff-password', '12345');
  expect(s.errorOf('password')).toBeUndefined();
  await s.press('submit-staff');
  expect(createStaff).toHaveBeenCalledWith(
    expect.objectContaining({ phone: '9812345678', password: '12345' }),
  );
});

test('a taken email is shown on the email field', async () => {
  createStaff.mockRejectedValueOnce(
    new ApiError('This email is already in use', 409, 'EMAIL_TAKEN'),
  );
  const s = await renderScreen();
  await s.press('role-assistant');
  await fillPerson(s, 'Pooja Rane');
  await s.pick('desk', 'Desk 1');
  await s.press('assign-doctor-2');
  await s.press('submit-staff');
  expect(s.errorOf('email')).toBe('This email is already in use');
  expect(s.onSaved).not.toHaveBeenCalled();

  await s.type('staff-email', 'pooja.rane@sunrise.example');
  expect(s.errorOf('email')).toBeUndefined();
});

test('if the options fail to load, it offers to try again', async () => {
  getOptions.mockRejectedValueOnce(
    new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
  );
  const s = await renderScreen();
  expect(s.allText()).toContain("Can't reach the server.");
  await s.press('retry');
  await s.press('back');
  expect(s.onClose).toHaveBeenCalled();
});
