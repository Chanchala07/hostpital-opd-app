// Doctor: a patient's record at this clinic — profile, past prescriptions,
// visits & vitals and lab reports — and the clinic's patient list to find
// old patients in. The history endpoints are doctor-only on the server.

import { apiRequest } from './client';
import type { RegisteredPatient } from './patients';
import type { PrescriptionItem } from './visits';

/** Patients per page; a shorter page means there are no more. */
export const PATIENTS_PAGE = 20;

/**
 * All patients, most recently updated first. For a doctor the server lists only
 * their own patients at this clinic (booked, seen or registered by them).
 * `search`: name, phone or PT code. The array is directly in `data`.
 */
export const listClinicPatients = (page = 1, search = '') =>
  apiRequest<RegisteredPatient[]>(
    `/patients?page=${page}&limit=${PATIENTS_PAGE}${
      search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''
    }`,
  );

export type Vitals = {
  temperatureF: number | null;
  /** "118/78" */
  bp: string | null;
  pulse: number | null;
  spo2: number | null;
  weightKg: number | null;
  heightCm: number | null;
  /** Temperature ≥ 100.4 °F. */
  hasFever: boolean;
  recordedAt: string | null;
};

/** GET /patients/{id}: the header of the record. */
export type PatientProfile = {
  id: number;
  patientCode: string;
  fullName: string;
  age: number | null;
  gender: 'female' | 'male' | 'other' | null;
  /** "34 M" */
  ageGender: string;
  phone: string | null;
  /** "YYYY-MM-DD" */
  dateOfBirth: string | null;
  bloodGroup: string | null;
  allergies: string[];
  conditions: string[];
  currentMedicines: string[];
  address: string | null;
  surgicalFamilyHistory: string | null;
  /** Completed visits at this clinic. */
  visitCount: number;
  firstVisitDate: string | null;
  lastVisitDate: string | null;
  latestVitals: Vitals | null;
};

export type PastPrescription = {
  prescriptionId: number;
  /** "RX-3381" */
  rxCode: string | null;
  visitId: number;
  /** Visit date, "YYYY-MM-DD". */
  date: string;
  doctor: { id: number; fullName: string; departmentName: string | null };
  complaint: string | null;
  diagnosis: string | null;
  outcome: string | null;
  advice: string | null;
  testsAdvised: string[];
  vitals: Vitals | null;
  medicines: PrescriptionItem[];
  medicineCount: number;
};

/** GET /patients/{id}/prescriptions (newest first). */
export type PrescriptionHistory = {
  totalVisits: number;
  items: PastPrescription[];
};

/** GET /patients/{id}/visits: one row of "Visits & vitals" (newest first). */
export type PastVisit = {
  visitId: number;
  date: string;
  status: 'in_progress' | 'completed' | string;
  diagnosis: string | null;
  /** Diagnosis, else the complaint; "In consultation" for today's open visit. */
  label: string | null;
  complaint: string | null;
  doctorName: string;
  vitals: Vitals | null;
  hasFever: boolean;
};

export type ReportFlag =
  | 'normal'
  | 'abnormal'
  | 'high'
  | 'low'
  | 'positive'
  | 'negative';

/** GET /patients/{id}/reports (newest first). */
export type LabReport = {
  id: number;
  visitId: number | null;
  name: string;
  reportDate: string;
  resultSummary: string | null;
  resultFlag: ReportFlag | null;
  fileUrl: string | null;
};

export const getPatientProfile = (patientId: number) =>
  apiRequest<PatientProfile>(`/patients/${patientId}`);

export const getPrescriptionHistory = (patientId: number) =>
  apiRequest<PrescriptionHistory>(`/patients/${patientId}/prescriptions`);

export const getVisitHistory = (patientId: number) =>
  apiRequest<PastVisit[]>(`/patients/${patientId}/visits`);

export const getLabReports = (patientId: number) =>
  apiRequest<LabReport[]>(`/patients/${patientId}/reports`);

/** GET /patients/{id}/visits/{visitId}: one visit, the whole day. */
export type VisitDetail = {
  id: number;
  appointmentId: number | null;
  /** "YYYY-MM-DD" */
  visitDate: string;
  status: 'in_progress' | 'completed';
  complaint: string | null;
  diagnosis: string | null;
  advice: string | null;
  testsAdvised: string[];
  outcome: string | null;
  doctor: { id: number; fullName: string; departmentName: string | null };
  /** Consultation started / finished (ISO times). */
  startedAt: string;
  completedAt: string | null;
  consultationMinutes: number | null;
  /** The booking the visit came from (null for an old visit without one). */
  appointment: {
    id: number;
    appointmentCode: string;
    /** "P-12" */
    token: string | null;
    /** "10:15 AM" */
    slotLabel: string | null;
    /** "New", "Follow-up"… */
    visitTypeLabel: string | null;
    /** "OPD desk", "Patient app"… */
    sourceLabel: string | null;
    reason: string | null;
    symptoms: string[];
    patientNote: string | null;
    fee: { amount: number | string; paymentStatus: string } | null;
    bookedAt: string;
    checkedInAt: string | null;
    /** From arriving to the consultation starting. */
    waitedMinutes: number | null;
  } | null;
  vitals: Vitals | null;
  prescription: {
    id: number;
    rxCode: string | null;
    status: 'draft' | 'final';
    items: PrescriptionItem[];
  } | null;
  followUp: {
    date: string;
    appointment: {
      id: number;
      token: string | null;
      slotLabel: string | null;
      statusLabel: string;
    } | null;
  } | null;
  /** Lab reports added for this visit. */
  reports: LabReport[];
};

export const getVisitDetail = (patientId: number, visitId: number) =>
  apiRequest<VisitDetail>(`/patients/${patientId}/visits/${visitId}`);
