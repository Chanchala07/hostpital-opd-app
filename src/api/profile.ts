// GET /auth/me: the signed-in person's profile. Staff and patients get
// different shapes (see isPatientMe).

import type { ApiRole } from './auth';
import { apiRequest } from './client';

export type OpdSessionDto = {
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
  weekdayLabel: string;
  /** "HH:mm" */
  startTime: string;
  endTime: string;
  slotMinutes: number;
};

/** A doctor an assistant works for. */
export type AssignedDoctor = {
  id: number;
  fullName: string;
  departmentName?: string | null;
  opdRoom?: string | null;
};

export type AssistantFacility = {
  id: number;
  name: string;
  isPrimary: boolean;
  desk: string | null;
  doctors: AssignedDoctor[];
};

export type StaffMe = {
  id: number;
  role: ApiRole;
  facility: { id: number; name: string } | null;
  fullName: string;
  /** Profile photo; null or missing: none. */
  photoPath?: string | null;
  email: string | null;
  phone: string | null;
  employeeId: string | null;
  status: string;
  /** "YYYY-MM-DD" */
  joiningDate: string | null;
  doctor: {
    departmentName: string | null;
    specialization: string | null;
    qualification: string | null;
    registrationNo: string | null;
    /** Years of experience; null when not given. */
    experienceYears?: number | null;
    opdRoom: string | null;
    consultMinutes: number | null;
    consultationFee: number | null;
    schedule: OpdSessionDto[];
  } | null;
  assistant: {
    desk: string | null;
    /** My doctors at the clinic I am working in now. */
    doctors: AssignedDoctor[];
    /** Every clinic I work in, with my doctors there. */
    facilities?: AssistantFacility[];
  } | null;
};

export type PatientProfileDto = {
  id: number;
  patientCode: string;
  fullName: string;
  /** "YYYY-MM-DD" */
  dateOfBirth: string | null;
  gender: 'female' | 'male' | 'other' | null;
  age: number | null;
  allergies: string[];
  conditions: string[];
};

export type PatientMe = {
  user: {
    id: number;
    role: 'patient';
    fullName: string;
    phone: string | null;
    email: string | null;
  };
  /** The account holder and any family members on the same number. */
  profiles: PatientProfileDto[];
};

export type MeResponse = StaffMe | PatientMe;

export const isPatientMe = (me: MeResponse): me is PatientMe =>
  'profiles' in me;

export const getMyProfile = () => apiRequest<MeResponse>('/auth/me');

/**
 * PATCH /auth/me (doctor / assistant): what they may change about themselves.
 * Send only what changed; null clears a doctor detail, "" clears the email.
 * The mobile (sign-in ID), employee ID and clinic settings stay with the
 * facility admin.
 */
export type OwnProfileUpdate = {
  fullName?: string;
  email?: string;
  doctor?: {
    specialization?: string | null;
    qualification?: string | null;
    registrationNo?: string | null;
    experienceYears?: number | null;
  };
};

export const updateMyProfile = (changes: OwnProfileUpdate) =>
  apiRequest<StaffMe>('/auth/me', { method: 'PATCH', body: changes });
