// Patient app: every prescription of my profiles (all visits, all clinics).
// Only finalised ones; a draft the doctor is still writing never shows.

import { apiRequest } from './client';
import type { MyVisitPhoto } from './myVisitPhotos';
import type { PrescriptionItem } from './visits';

export type MyPrescription = {
  id: number;
  /** "RX-3502" */
  rxCode: string | null;
  /** Visit day, "YYYY-MM-DD". */
  date: string;
  finalizedAt: string | null;
  /** "P-12" */
  token: string | null;
  complaint: string | null;
  diagnosis: string | null;
  /** "YYYY-MM-DD" */
  followUpDate: string | null;
  patient: { id: number; patientCode: string; fullName: string };
  doctor: { id: number; fullName: string; departmentName: string | null };
  facility: { id: number; name: string };
  medicines: PrescriptionItem[];
  medicineCount: number;
  /** Its visit, for the photos (an older server leaves it out). */
  visitId?: number;
  /** Photos of the paper prescription, the doctor's and mine (an older server leaves it out). */
  photoCount?: number;
};

export type MyPrescriptionDetail = MyPrescription & {
  advice: string | null;
  testsAdvised: string[];
  vitals: {
    temperatureF: number | null;
    bp: string | null;
    pulse: number | null;
    spo2: number | null;
    weightKg: number | null;
    hasFever: boolean;
  } | null;
  doctor: MyPrescription['doctor'] & {
    /** Profile photo; null or missing: none. */
    photoPath?: string | null;
    qualification: string | null;
    registrationNo: string | null;
    opdRoom: string | null;
  };
  facility: MyPrescription['facility'] & {
    address: string | null;
    city: string | null;
    phone: string | null;
  };
  /** Oldest first (an older server leaves it out). */
  photos?: MyVisitPhoto[];
};

/** Prescriptions per page; a shorter page means there are no more. */
export const MY_PRESCRIPTIONS_PAGE = 20;

/**
 * Newest visit first. `data` is the list (paging info is in `meta`).
 * `patientId`: one of my profiles only.
 */
export const listMyPrescriptions = (page = 1, patientId?: number) =>
  apiRequest<MyPrescription[]>(
    `/me/prescriptions?page=${page}&limit=${MY_PRESCRIPTIONS_PAGE}${
      patientId != null ? `&patientId=${patientId}` : ''
    }`,
  );

export const getMyPrescription = (id: number) =>
  apiRequest<MyPrescriptionDetail>(`/me/prescriptions/${id}`);

/** One visit: the patient, doctor, clinic, day and token of an appointment. */
export type VisitKey = {
  patientId: number;
  doctorId: number;
  facilityId: number;
  /** "YYYY-MM-DD" (a visit's day is its appointment's day) */
  date: string;
  /** "A-13"; null without a token */
  token: string | null;
};

/** Written at that visit (the token tells two visits on one day apart). */
export const isPrescriptionOf = (rx: MyPrescription, v: VisitKey) =>
  rx.patient.id === v.patientId &&
  rx.doctor.id === v.doctorId &&
  rx.facility.id === v.facilityId &&
  rx.date === v.date &&
  (rx.token ?? null) === v.token;

/** Pages findPrescriptionOf reads at most (20 prescriptions each). */
export const FIND_MAX_PAGES = 10;

/**
 * The prescription written at a visit, or null when there's none. The server
 * doesn't link an appointment to its prescription, so this reads the
 * patient's prescriptions (newest visit first) until it passes the visit's day.
 */
export async function findPrescriptionOf(
  v: VisitKey,
): Promise<MyPrescriptionDetail | null> {
  for (let page = 1; page <= FIND_MAX_PAGES; page++) {
    const rows = await listMyPrescriptions(page, v.patientId);
    const hit = rows.find(rx => isPrescriptionOf(rx, v));
    if (hit) {
      return getMyPrescription(hit.id);
    }
    const last = rows[rows.length - 1];
    if (!last || rows.length < MY_PRESCRIPTIONS_PAGE || last.date < v.date) {
      return null; // the last page, or already older than the visit
    }
  }
  return null;
}
