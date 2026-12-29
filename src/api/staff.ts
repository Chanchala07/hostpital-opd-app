// Staff management: a doctor can add doctors and assistants to their facility.

import { apiRequest } from './client';

export type StaffFormOptions = {
  facility: { id: number; name: string; facilityCode: string };
  departments: { id: number; name: string }[];
  /** e.g. ["Desk 1", "Desk 2", "Desk 3"] */
  desks: string[];
  /** The facility's doctors, for assigning an assistant. */
  doctors: {
    id: number;
    fullName: string;
    departmentName: string | null;
    opdRoom: string | null;
  }[];
  suggestedEmployeeId: string;
  defaultSchedule: {
    startTime: string;
    endTime: string;
    slotMinutes: number;
    /** 0 = Sunday … 6 = Saturday */
    weekdays: number[];
  };
};

export type OpdSession = {
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
  /** "HH:mm" */
  startTime: string;
  endTime: string;
  slotMinutes: number;
};

/**
 * Everyone signs in with their mobile number. With `password` (5–16 characters) the account is active at once and
 * nothing is sent; without it they get a set-password link (by SMS, and email if given).
 */
type Person = {
  fullName: string;
  phone: string;
  email?: string;
  password?: string;
};

export type NewStaff =
  | (Person & {
      role: 'doctor';
      doctor: {
        specialization: string;
        qualification: string;
        registrationNo: string;
        /** Years of experience (optional). */
        experienceYears?: number;
        departmentId: number;
        /** Optional: left out for none. */
        opdRoom?: string;
        consultationFee: number;
        schedule: OpdSession[];
      };
    })
  | (Person & {
      role: 'assistant';
      assistant: { desk: string; doctorIds: number[] };
    });

export type CreatedStaff = {
  staff: {
    id: number;
    fullName: string;
    role: string;
    /** Their sign-in ID when there is no email. */
    employeeId?: string;
    email?: string | null;
  };
  /** null when a default password was given (no link is sent). */
  invite: {
    channels: ('sms' | 'email')[];
    expiresAt: string;
    devLink?: string;
  } | null;
};

export const getStaffFormOptions = () =>
  apiRequest<StaffFormOptions>('/staff/form-options');

/** Creates the account: active with the given password, or "invited" with a set-password link. */
export const createStaff = (input: NewStaff) =>
  apiRequest<CreatedStaff>('/staff', { method: 'POST', body: input });
