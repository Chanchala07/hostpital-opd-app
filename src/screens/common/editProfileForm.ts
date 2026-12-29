// The Edit profile form for doctors and assistants (PATCH /auth/me):
// name, email and, for doctors, specialization / qualification / registration
// no. / years of experience.

import type { OwnProfileUpdate, StaffMe } from '../../api/profile';
import {
  experienceError,
  experienceText,
  experienceValue,
} from '../../utils/experience';

export type EditProfileForm = {
  fullName: string;
  email: string;
  specialization: string;
  qualification: string;
  registrationNo: string;
  /** Years, digits only ("" = not given). */
  experience: string;
};

export type EditProfileErrors = Partial<Record<keyof EditProfileForm, string>>;

/** Same limits as the backend. */
export const PROFILE_LIMITS: Record<keyof EditProfileForm, number> = {
  fullName: 120,
  email: 190,
  specialization: 100,
  qualification: 120,
  registrationNo: 60,
  experience: 2,
};

const DOCTOR_FIELDS = [
  'specialization',
  'qualification',
  'registrationNo',
] as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function formFromMe(me: StaffMe): EditProfileForm {
  return {
    fullName: me.fullName ?? '',
    email: me.email ?? '',
    specialization: me.doctor?.specialization ?? '',
    qualification: me.doctor?.qualification ?? '',
    registrationNo: me.doctor?.registrationNo ?? '',
    experience: experienceText(me.doctor?.experienceYears),
  };
}

export function validateEditProfile(
  form: EditProfileForm,
  isDoctor: boolean,
): EditProfileErrors {
  const errors: EditProfileErrors = {};
  if (form.fullName.trim().length < 2) {
    errors.fullName = 'Enter your full name';
  }
  if (form.email.trim() && !EMAIL.test(form.email.trim())) {
    errors.email = 'Enter a valid email, or leave it empty';
  }
  const fields: (keyof EditProfileForm)[] = [
    'fullName',
    'email',
    ...(isDoctor ? DOCTOR_FIELDS : []),
  ];
  for (const key of fields) {
    if (!errors[key] && form[key].trim().length > PROFILE_LIMITS[key]) {
      errors[key] = `At most ${PROFILE_LIMITS[key]} characters`;
    }
  }
  if (isDoctor && experienceError(form.experience)) {
    errors.experience = experienceError(form.experience);
  }
  return errors;
}

/**
 * Only what changed. A cleared doctor detail is sent as null, a cleared
 * email as "". Empty when nothing changed.
 */
export function profileChanges(
  before: EditProfileForm,
  after: EditProfileForm,
  isDoctor: boolean,
): OwnProfileUpdate {
  const changes: OwnProfileUpdate = {};
  const fullName = after.fullName.trim();
  const email = after.email.trim();
  if (fullName !== before.fullName) {
    changes.fullName = fullName;
  }
  if (email.toLowerCase() !== before.email.toLowerCase()) {
    changes.email = email;
  }
  if (isDoctor) {
    const doctor: NonNullable<OwnProfileUpdate['doctor']> = {};
    for (const key of DOCTOR_FIELDS) {
      const value = after[key].trim();
      if (value !== before[key]) {
        doctor[key] = value || null;
      }
    }
    if (after.experience.trim() !== before.experience) {
      doctor.experienceYears = experienceValue(after.experience.trim());
    }
    if (Object.keys(doctor).length > 0) {
      changes.doctor = doctor;
    }
  }
  return changes;
}
