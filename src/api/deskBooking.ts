// Assistant desk: book a patient into a doctor's free slot with just their
// mobile number and name (POST /appointments/quick).

import { ApiError, apiCall, apiRequest } from './client';
import type { DaySlots } from './booking';
import type { RegisteredPatient } from './patients';

/** Which clinic a staff call is for (the assistant may work in several). */
const clinicHeader = (facilityId?: number) =>
  facilityId ? { 'X-Facility-Id': String(facilityId) } : undefined;

/** The doctor's slots on one day at one clinic. */
export const getDoctorSlots = (
  doctorId: number,
  date: string,
  facilityId?: number,
) =>
  apiRequest<DaySlots>(
    `/doctors/${doctorId}/slots?date=${date}${
      facilityId ? `&facilityId=${facilityId}` : ''
    }`,
  );

/** Someone on a mobile number, to put a name to it in the booking popup. */
export type NumberPatient = {
  id: number;
  /** "PT-21075" */
  patientCode: string;
  fullName: string;
  /** "34 M"; '' when not known. */
  ageGender: string;
  /** Already registered at this clinic (else booking adds them here). */
  registeredHere: boolean;
};

/**
 * Everyone on a 10-digit mobile number, in any clinic (also patient-app
 * sign-ups who never booked), the one booking would pick first
 * (GET /patients/on-number). A server without it: this clinic's registry.
 */
export const patientsOnNumber = async (
  mobile: string,
  facilityId?: number,
): Promise<NumberPatient[]> => {
  const headers = clinicHeader(facilityId);
  try {
    return await apiRequest<NumberPatient[]>(
      `/patients/on-number?phone=${encodeURIComponent(mobile)}`,
      { headers },
    );
  } catch (e) {
    // Not on this server yet: 404, or GET /patients/:id refusing the "id".
    if (!(e instanceof ApiError) || (e.status !== 404 && e.status !== 400)) {
      throw e;
    }
  }
  const found = await apiRequest<RegisteredPatient[]>(
    `/patients?search=${encodeURIComponent(mobile)}&limit=10`,
    { headers },
  );
  return found
    .filter(p => (p.phone ?? '').replace(/\D/g, '').endsWith(mobile))
    .map(p => ({
      id: p.id,
      patientCode: p.patientCode,
      fullName: p.fullName,
      ageGender: p.ageGender,
      registeredHere: true,
    }));
};

export type QuickBookInput = {
  /** Leave out for the clinic the assistant is working in. */
  facilityId?: number;
  doctorId: number;
  /** "YYYY-MM-DD" */
  date: string;
  /** "HH:mm" from the slots */
  slotTime: string;
  /** 10-digit mobile number */
  phone: string;
  fullName: string;
};

export type QuickBooked = {
  appointment: {
    id: number;
    opdDate: string;
    slotTime: string;
    slotLabel: string | null;
    token: { number: number; label: string } | null;
    patient: { id: number; fullName: string; patientCode: string };
    doctor?: { id: number; fullName: string; opdRoom: string | null };
  };
  /** isNew = registered just now with this mobile number and name. */
  patient: { id: number; fullName: string; phone: string; isNew: boolean };
  /** needsPassword = they set a password the first time they sign in. */
  account: { created: boolean; needsPassword: boolean };
};

/**
 * Same mobile number and name as a registered patient: booked straight away.
 * Otherwise the patient is registered with those two details, then booked.
 */
export const quickBook = (input: QuickBookInput) =>
  apiCall<QuickBooked>('/appointments/quick', { method: 'POST', body: input });
