/**
 * @format
 */

import React from 'react';
import { Alert, Text, type AlertButton } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ApiError } from '../src/api/client';
import { API_BASE_URL } from '../src/api/config';
import * as profileApi from '../src/api/profile';
import * as photoApi from '../src/api/staffPhotos';
import { AuthContext } from '../src/auth/AuthContext';
import type { User } from '../src/auth/types';
import ProfileScreen from '../src/screens/common/ProfileScreen';
import {
  formFromMe,
  profileChanges,
  validateEditProfile,
} from '../src/screens/common/editProfileForm';
import {
  birthdayLabel,
  formatMobile,
  scheduleRows,
  toProfileDetails,
} from '../src/screens/common/profileDetails';
import * as camera from '../src/utils/camera';

jest.mock('../src/api/profile', () => ({
  ...jest.requireActual('../src/api/profile'),
  getMyProfile: jest.fn(),
  updateMyProfile: jest.fn(),
}));
jest.mock('../src/api/staffPhotos', () => ({
  ...jest.requireActual('../src/api/staffPhotos'),
  uploadStaffPhoto: jest.fn(),
  removeStaffPhoto: jest.fn(),
}));
jest.mock('../src/utils/camera', () => ({
  ...jest.requireActual('../src/utils/camera'),
  takePhoto: jest.fn(),
  choosePhoto: jest.fn(),
}));
const getMyProfile = profileApi.getMyProfile as jest.Mock;
const updateMyProfile = profileApi.updateMyProfile as jest.Mock;
const uploadStaffPhoto = photoApi.uploadStaffPhoto as jest.Mock;
const removeStaffPhoto = photoApi.removeStaffPhoto as jest.Mock;
const takePhoto = camera.takePhoto as jest.Mock;
const choosePhoto = camera.choosePhoto as jest.Mock;

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

// Signed-in users (from the login response).
const DOCTOR: User = {
  id: '2',
  name: 'Dr. Sarah Johnson',
  email: 'sarah.johnson@swapinfotech.com',
  mobile: '9876506543',
  role: 'doctor',
};
const ASSISTANT: User = {
  id: '7',
  name: 'Neha Patil',
  email: 'neha.patil@swapinfotech.com',
  mobile: '9000003301',
  role: 'assistant',
};
const PATIENT: User = {
  id: '31',
  name: 'Ritu Sharma',
  email: 'ritu@gmail.com',
  mobile: '9876543210',
  role: 'patient',
};

// GET /auth/me responses.
const weekdays = (from: number, to: number, endTime = '13:00') =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    weekday: from + i,
    weekdayLabel: '',
    startTime: '09:00',
    endTime,
    slotMinutes: 15,
  }));
const DOCTOR_ME: profileApi.StaffMe = {
  id: 2,
  role: 'doctor',
  facility: { id: 1, name: 'Sunrise Clinic' },
  fullName: 'Dr. Sarah Johnson',
  email: 'sarah.johnson@swapinfotech.com',
  phone: '+919876506543',
  employeeId: 'EMP-1021',
  status: 'active',
  joiningDate: '2024-01-15',
  doctor: {
    departmentName: 'General Medicine',
    specialization: 'Internal Medicine',
    qualification: 'MBBS, MD (Medicine)',
    registrationNo: 'MMC-2011-48213',
    experienceYears: 14,
    opdRoom: 'Room 103',
    consultMinutes: 15,
    consultationFee: 500,
    schedule: [...weekdays(1, 5), ...weekdays(6, 6, '12:00')],
  },
  assistant: null,
};
const ASSISTANT_ME: profileApi.StaffMe = {
  ...DOCTOR_ME,
  id: 7,
  role: 'assistant',
  fullName: 'Neha Patil',
  email: 'neha.patil@swapinfotech.com',
  phone: '+919000003301',
  employeeId: 'EMP-1030',
  doctor: null,
  assistant: {
    desk: 'Desk 1',
    doctors: [
      { id: 2, fullName: 'Dr. Sarah Johnson' },
      { id: 3, fullName: 'Dr. Rajesh Mehta' },
    ],
  },
};
const PATIENT_ME: profileApi.PatientMe = {
  user: {
    id: 31,
    role: 'patient',
    fullName: 'Ritu Sharma',
    phone: '+919876543210',
    email: 'ritu@gmail.com',
  },
  profiles: [
    {
      id: 59,
      patientCode: 'PT-10059',
      fullName: 'Aarav Sharma',
      dateOfBirth: '2018-06-02',
      gender: 'male',
      age: 8,
      allergies: [],
      conditions: [],
    },
    {
      id: 58,
      patientCode: 'PT-10058',
      fullName: 'Ritu Sharma',
      dateOfBirth: '1992-03-14',
      gender: 'female',
      age: 34,
      allergies: ['Penicillin', 'Dust'],
      conditions: ['Asthma'],
    },
  ],
};

beforeEach(() => {
  getMyProfile.mockReset();
  updateMyProfile.mockReset();
  uploadStaffPhoto.mockReset();
  removeStaffPhoto.mockReset().mockResolvedValue({ photoPath: null });
  takePhoto.mockReset();
  choosePhoto.mockReset();
});
afterEach(() => jest.restoreAllMocks());

async function renderProfile(
  user: User,
  options: { onBack?: () => void; onAddStaff?: () => void } = {},
) {
  const signOut = jest.fn();
  const updateUser = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <AuthContext.Provider
          value={{
            user,
            signIn: jest.fn(),
            signUp: jest.fn(),
            setFirstPassword: jest.fn(),
            signOut,
            updateUser,
          }}
        >
          <ProfileScreen {...options} />
        </AuthContext.Provider>
      </SafeAreaProvider>,
    );
  });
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
  const allText = () => textOf(renderer.root);
  const byId = (testID: string) => renderer.root.findAllByProps({ testID })[0];
  const section = (title: string) => textOf(byId(`section-${title}`));
  const press = (testID: string) =>
    ReactTestRenderer.act(async () => {
      byId(testID).props.onPress();
    });
  const type = (testID: string, value: string) =>
    ReactTestRenderer.act(async () => {
      byId(testID).props.onChangeText(value);
    });
  return { allText, byId, section, press, type, signOut, updateUser };
}

test('loads the profile from GET /auth/me, showing the sign-in name meanwhile', async () => {
  let resolve!: (me: profileApi.MeResponse) => void;
  getMyProfile.mockReturnValue(new Promise(r => (resolve = r)));
  const s = await renderProfile(DOCTOR);
  expect(getMyProfile).toHaveBeenCalledTimes(1);
  expect(s.allText()).toMatch(/Dr\. Sarah Johnson\nDoctor\nLoading…/);
  expect(s.byId('profile-loading')).toBeDefined();

  await ReactTestRenderer.act(async () => resolve(DOCTOR_ME));
  expect(s.byId('profile-loading')).toBeUndefined();
  expect(s.allText()).toMatch(/Doctor\nGeneral Medicine · Room 103/);
});

test('doctor: work, OPD (fee + grouped schedule) and contact from the API', async () => {
  getMyProfile.mockResolvedValue(DOCTOR_ME);
  const s = await renderProfile(DOCTOR);
  expect(s.byId('back')).toBeUndefined();
  expect(s.section('Work')).toBe(
    [
      'Work',
      'Specialisation',
      'Internal Medicine',
      'Qualification',
      'MBBS, MD (Medicine)',
      'Registration no.',
      'MMC-2011-48213',
      'Experience',
      '14 years',
      'Employee ID',
      'EMP-1021',
    ].join('\n'),
  );
  expect(s.section('OPD')).toBe(
    [
      'OPD',
      'Clinic',
      'Sunrise Clinic',
      'Room',
      'Room 103',
      'Consultation fee',
      '₹500',
      'Mon–Fri',
      '09:00 AM – 01:00 PM · 15 min',
      'Sat',
      '09:00 AM – 12:00 PM · 15 min',
    ].join('\n'),
  );
  expect(s.section('Contact')).toBe(
    [
      'Contact',
      'Mobile',
      '+91 98765 06543',
      'Email',
      'sarah.johnson@swapinfotech.com',
    ].join('\n'),
  );
});

test('assistant: desk and assigned doctors from the API', async () => {
  getMyProfile.mockResolvedValue(ASSISTANT_ME);
  const s = await renderProfile(ASSISTANT, { onBack: jest.fn() });
  expect(s.allText()).toMatch(/Neha Patil\nAssistant\nFront desk · Desk 1/);
  expect(s.section('Work')).toBe(
    [
      'Work',
      'Employee ID',
      'EMP-1030',
      'Clinic',
      'Sunrise Clinic',
      'Desk',
      'Desk 1',
      'Doctors',
      'Dr. Sarah Johnson, Dr. Rajesh Mehta',
    ].join('\n'),
  );
  expect(s.allText()).not.toMatch(/Specialisation|Allergies/);
});

test('patient: own record, health in red, family members; back works', async () => {
  getMyProfile.mockResolvedValue(PATIENT_ME);
  const onBack = jest.fn();
  const s = await renderProfile(PATIENT, { onBack });
  expect(s.allText()).toMatch(/Ritu Sharma\nPatient\nPatient ID PT-10058/);
  expect(s.section('Personal')).toMatch(
    /Patient ID\nPT-10058\nDate of birth\n14 Mar 1992 · \d+ yrs\nGender\nFemale/,
  );
  expect(s.section('Health')).toBe(
    [
      'Health',
      'Allergies',
      'Penicillin, Dust',
      'Existing conditions',
      'Asthma',
    ].join('\n'),
  );
  expect(s.section('Family members')).toBe(
    ['Family members', 'Aarav Sharma', 'PT-10059 · 8 yrs'].join('\n'),
  );
  expect(s.allText()).not.toMatch(/Blood group|Emergency/);

  await s.press('back');
  expect(onBack).toHaveBeenCalled();
});

test('if the profile fails to load, it says why and can try again', async () => {
  getMyProfile.mockRejectedValueOnce(
    new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
  );
  getMyProfile.mockResolvedValueOnce(DOCTOR_ME);
  const s = await renderProfile(DOCTOR);
  expect(s.byId('profile-error').props.children).toBe(
    "Can't reach the server.",
  );
  // Still usable: name from sign-in, settings and sign out.
  expect(s.allText()).toMatch(/Dr\. Sarah Johnson\nDoctor/);
  expect(s.byId('sign-out')).toBeDefined();

  await s.press('profile-retry');
  expect(s.byId('profile-error')).toBeUndefined();
  expect(s.section('Work')).toContain('MMC-2011-48213');
});

test('settings only has Change password; edit is a placeholder for patients', async () => {
  getMyProfile.mockResolvedValue(PATIENT_ME);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const s = await renderProfile(PATIENT);
  expect(s.allText()).toMatch(/Settings\nChange password\nSign out/);
  expect(s.allText()).not.toMatch(
    /Notifications|Language|Help & support|Privacy & terms/,
  );
  await s.press('setting-password');
  expect(alert.mock.lastCall?.[0]).toBe('Change password');
  await s.press('edit-profile');
  expect(alert.mock.lastCall?.[0]).toBe('Edit profile');
  expect(s.byId('edit-save')).toBeUndefined();
});

test('doctor edits their own name, email and professional details', async () => {
  getMyProfile.mockResolvedValue(DOCTOR_ME);
  const s = await renderProfile(DOCTOR);
  await s.press('edit-profile');
  // Starts from the saved details; mobile and clinic settings are the admin's
  expect(s.byId('edit-fullName').props.value).toBe('Dr. Sarah Johnson');
  expect(s.byId('edit-registrationNo').props.value).toBe('MMC-2011-48213');
  expect(s.allText()).toContain(
    'Mobile +91 98765 06543 is how you sign in, so only your facility admin can change it, along with your employee ID and clinic settings (room, token, fee and timings).',
  );
  expect(s.byId('edit-phone')).toBeUndefined();

  await s.type('edit-fullName', '  Dr. Sarah J. Johnson ');
  await s.type('edit-specialization', 'Family medicine');
  await s.type('edit-registrationNo', '');
  const saved = {
    ...DOCTOR_ME,
    fullName: 'Dr. Sarah J. Johnson',
    doctor: {
      ...DOCTOR_ME.doctor!,
      specialization: 'Family medicine',
      registrationNo: null,
    },
  };
  updateMyProfile.mockResolvedValue(saved);
  await s.press('edit-save');

  // Only what changed; a cleared detail is null
  expect(updateMyProfile).toHaveBeenCalledWith({
    fullName: 'Dr. Sarah J. Johnson',
    doctor: { specialization: 'Family medicine', registrationNo: null },
  });
  expect(s.byId('edit-save')).toBeUndefined(); // sheet closed
  expect(s.allText()).toMatch(/Dr\. Sarah J\. Johnson\nDoctor/);
  expect(s.section('Work')).toContain('Family medicine');
  expect(s.updateUser).toHaveBeenCalledWith({
    name: 'Dr. Sarah J. Johnson',
    email: 'sarah.johnson@swapinfotech.com',
  });
});

test('doctor changes or clears their years of experience', async () => {
  getMyProfile.mockResolvedValue(DOCTOR_ME);
  const s = await renderProfile(DOCTOR);
  await s.press('edit-profile');
  expect(s.byId('edit-experience').props.value).toBe('14');

  // digits only, at most 70
  await s.type('edit-experience', '8o');
  expect(s.byId('edit-experience').props.value).toBe('8');
  await s.type('edit-experience', '80');
  await s.press('edit-save');
  expect(s.byId('error-experience').props.children).toBe(
    'Experience must be at most 70 years',
  );
  expect(updateMyProfile).not.toHaveBeenCalled();

  updateMyProfile.mockResolvedValue({
    ...DOCTOR_ME,
    doctor: { ...DOCTOR_ME.doctor!, experienceYears: 15 },
  });
  await s.type('edit-experience', '15');
  await s.press('edit-save');
  expect(updateMyProfile).toHaveBeenCalledWith({
    doctor: { experienceYears: 15 },
  });
  expect(s.section('Work')).toContain('Experience\n15 years');

  // cleared: sent as null
  updateMyProfile.mockResolvedValue({
    ...DOCTOR_ME,
    doctor: { ...DOCTOR_ME.doctor!, experienceYears: null },
  });
  await s.press('edit-profile');
  await s.type('edit-experience', '');
  await s.press('edit-save');
  expect(updateMyProfile).toHaveBeenLastCalledWith({
    doctor: { experienceYears: null },
  });
});

const KEY = 'a1'.repeat(16);
const PHOTO = { uri: 'file:///cache/me.jpg', base64: 'bWU=' };

/** Taps a button of the alert that `open` shows; returns the later alerts. */
async function alertButton(open: () => Promise<void>, button: string) {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await open();
  const buttons = alert.mock.calls[0][2] as AlertButton[];
  await ReactTestRenderer.act(async () => {
    await buttons.find(b => b.text === button)?.onPress?.();
  });
  const later = alert.mock.calls.slice(1);
  alert.mockRestore();
  return { buttons: buttons.map(b => b.text), later };
}

test('doctor changes their own photo from Edit profile: saved at once', async () => {
  getMyProfile.mockResolvedValue(DOCTOR_ME); // no photo yet: initials
  const s = await renderProfile(DOCTOR);
  expect(s.byId('avatar-photo')).toBeUndefined();

  await s.press('edit-profile');
  expect(s.allText()).toMatch(
    /Profile photo\nPatients see it when they book\. Saved at once\.\nAdd photo/,
  );
  takePhoto.mockResolvedValue(PHOTO);
  uploadStaffPhoto.mockResolvedValue({
    photoPath: `/public/staff-photos/${DOCTOR_ME.id}/${KEY}`,
  });
  const chosen = await alertButton(
    () => s.press('profile-photo-add'),
    'Take photo',
  );
  expect(chosen.buttons).toEqual([
    'Take photo',
    'Choose from gallery',
    'Cancel',
  ]);
  expect(takePhoto).toHaveBeenCalledWith({
    maxSide: camera.PROFILE_PHOTO_SIDE,
  });
  expect(uploadStaffPhoto).toHaveBeenCalledWith(DOCTOR_ME.id, PHOTO.base64);
  expect(updateMyProfile).not.toHaveBeenCalled(); // not part of Save

  const uri = `${API_BASE_URL}/public/staff-photos/${DOCTOR_ME.id}/${KEY}`;
  expect(s.byId('avatar-photo').props.source).toEqual({ uri });
  expect(s.byId('profile-photo-image').props.source).toEqual({ uri });

  // An image that can't be loaded shows the initials instead.
  await ReactTestRenderer.act(async () => {
    s.byId('avatar-photo').props.onError();
  });
  expect(s.byId('avatar-photo')).toBeUndefined();

  // Remove asks first.
  const removed = await alertButton(
    () => s.press('profile-photo-remove'),
    'Remove',
  );
  expect(removed.buttons).toEqual(['Cancel', 'Remove']);
  expect(removeStaffPhoto).toHaveBeenCalledWith(DOCTOR_ME.id);
  expect(s.byId('profile-photo-image')).toBeUndefined();
  expect(s.allText()).toMatch(/Add photo/);
});

test('assistant: a photo that cannot be uploaded is reported and the old one stays', async () => {
  getMyProfile.mockResolvedValue({
    ...ASSISTANT_ME,
    photoPath: `/public/staff-photos/${ASSISTANT_ME.id}/${KEY}`,
  });
  const s = await renderProfile(ASSISTANT);
  const uri = `${API_BASE_URL}/public/staff-photos/${ASSISTANT_ME.id}/${KEY}`;
  expect(s.byId('avatar-photo').props.source).toEqual({ uri });

  await s.press('edit-profile');
  expect(s.allText()).toMatch(
    /Profile photo\nSaved at once\.\nChange photo\nRemove/,
  );
  choosePhoto.mockResolvedValue(PHOTO);
  uploadStaffPhoto.mockRejectedValue(new Error('Photo too large'));
  const { later } = await alertButton(
    () => s.press('profile-photo-add'),
    'Choose from gallery',
  );
  expect(later).toEqual([['Photo not saved', 'Photo too large']]);
  expect(s.byId('avatar-photo').props.source).toEqual({ uri });
  expect(s.byId('profile-photo-image').props.source).toEqual({ uri });
});

test('assistant edits name and email; problems are shown on the form', async () => {
  getMyProfile.mockResolvedValue(ASSISTANT_ME);
  const s = await renderProfile(ASSISTANT);
  await s.press('edit-profile');
  expect(s.byId('edit-specialization')).toBeUndefined();
  expect(s.byId('edit-note')).toBeDefined();
  expect(s.allText()).toContain('clinic settings (desk and doctors).');

  // Checked before sending
  await s.type('edit-fullName', 'N');
  await s.type('edit-email', 'neha@');
  await s.press('edit-save');
  expect(updateMyProfile).not.toHaveBeenCalled();
  expect(s.byId('error-fullName').props.children).toBe('Enter your full name');
  expect(s.byId('error-email').props.children).toBe(
    'Enter a valid email, or leave it empty',
  );

  // Email used by someone else: shown under the field, sheet stays open
  await s.type('edit-fullName', 'Neha R. Patil');
  await s.type('edit-email', 'sarah.johnson@swapinfotech.com');
  updateMyProfile.mockRejectedValueOnce(
    new ApiError(
      'This email is already used by another account',
      409,
      'EMAIL_TAKEN',
    ),
  );
  await s.press('edit-save');
  expect(s.byId('error-email').props.children).toBe(
    'This email is already used by another account',
  );

  // Any other failure: a message on the sheet
  updateMyProfile.mockRejectedValueOnce(
    new ApiError('Could not reach the server', 0, 'NETWORK'),
  );
  await s.press('edit-save');
  expect(s.byId('edit-failure').props.children).toBe(
    'Could not reach the server',
  );

  // Nothing changed: just closes
  await s.press('edit-cancel');
  await s.press('edit-profile');
  await s.press('edit-save');
  expect(updateMyProfile).toHaveBeenCalledTimes(2);
  expect(s.byId('edit-save')).toBeUndefined();
});

test('edit waits for the profile to load', async () => {
  getMyProfile.mockReturnValue(new Promise(() => {}));
  const s = await renderProfile(ASSISTANT);
  expect(s.byId('edit-profile').props.disabled).toBe(true);
});

test('edit profile form: checks and only the changes', () => {
  const before = formFromMe(DOCTOR_ME);
  expect(validateEditProfile(before, true)).toEqual({});
  expect(
    validateEditProfile(
      { ...before, fullName: ' ', qualification: 'x'.repeat(121) },
      true,
    ),
  ).toEqual({
    fullName: 'Enter your full name',
    qualification: 'At most 120 characters',
  });
  expect(profileChanges(before, before, true)).toEqual({});
  expect(
    profileChanges(
      before,
      { ...before, email: ' SARAH.JOHNSON@swapinfotech.com ' },
      true,
    ),
  ).toEqual({});
  expect(profileChanges(before, { ...before, email: '' }, true)).toEqual({
    email: '',
  });
  // Assistants never send doctor details
  expect(
    profileChanges(before, { ...before, specialization: 'X' }, false),
  ).toEqual({});
});

test('doctors get "Add doctor or assistant"; others do not', async () => {
  getMyProfile.mockResolvedValue(DOCTOR_ME);
  const onAddStaff = jest.fn();
  const doctor = await renderProfile(DOCTOR, { onAddStaff });
  expect(doctor.allText()).toMatch(/Clinic team\nAdd doctor or assistant/);
  await doctor.press('add-staff');
  expect(onAddStaff).toHaveBeenCalled();

  getMyProfile.mockResolvedValue(ASSISTANT_ME);
  const assistant = await renderProfile(ASSISTANT);
  expect(assistant.byId('add-staff')).toBeUndefined();
});

test('sign out asks first', async () => {
  getMyProfile.mockResolvedValue(ASSISTANT_ME);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const { press, signOut } = await renderProfile(ASSISTANT);
  await press('sign-out');
  expect(signOut).not.toHaveBeenCalled();
  const [title, , buttons] = alert.mock.lastCall!;
  expect(title).toBe('Sign out?');
  await ReactTestRenderer.act(async () => {
    buttons?.[1].onPress?.();
  });
  expect(signOut).toHaveBeenCalled();
});

describe('profile details', () => {
  test('schedule rows group neighbouring days with the same hours', () => {
    expect(scheduleRows([])).toEqual([{ label: 'OPD days', value: 'Not set' }]);
    const rows = scheduleRows([
      ...weekdays(1, 3),
      ...weekdays(5, 5),
      // Two sessions on Saturday
      {
        weekday: 6,
        weekdayLabel: '',
        startTime: '17:00',
        endTime: '19:00',
        slotMinutes: 20,
      },
      ...weekdays(6, 6),
    ]);
    expect(rows).toEqual([
      { label: 'Mon–Wed', value: '09:00 AM – 01:00 PM · 15 min' },
      { label: 'Fri', value: '09:00 AM – 01:00 PM · 15 min' },
      {
        label: 'Sat',
        value: '09:00 AM – 01:00 PM · 15 min, 05:00 PM – 07:00 PM · 20 min',
      },
    ]);
  });

  test('dates, mobile numbers and a patient without a profile yet', () => {
    expect(birthdayLabel('1992-03-14', new Date(2026, 10, 18))).toBe(
      '14 Mar 1992 · 34 yrs',
    );
    expect(birthdayLabel('not a date', new Date())).toBe('not a date');
    expect(formatMobile('+919876506543')).toBe('+91 98765 06543');
    expect(formatMobile(null)).toBe('—');

    const details = toProfileDetails({ ...PATIENT_ME, profiles: [] });
    expect(details.headline).toBe('No patient profile yet');
    expect(details.sections.map(s => s.title)).toEqual(['Contact']);
  });
});
