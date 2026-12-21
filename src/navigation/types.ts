import type { NavigatorScreenParams } from '@react-navigation/native';
import type { PatientFilter } from '../screens/common/patientListModel';

export type RootStackParamList = {
  Login: undefined;
  /** Signed out: a new patient creates their account (one step). */
  CreateAccount: undefined;
  /** Signed out: send a link to set a new password (number from Login). */
  ForgotPassword: { mobile?: string } | undefined;
  DoctorApp: NavigatorScreenParams<DoctorTabParamList> | undefined;
  PatientApp: undefined;
  AssistantApp: NavigatorScreenParams<AssistantTabParamList> | undefined;
  /** Shared profile page, opened on top of any role's screens. */
  Profile: undefined;
  /** Patient only: full-screen booking flow (covers the tab bar). */
  BookAppointment: undefined;
  /** Patient only: live status of today's token. */
  TokenStatus: { appointmentId?: number } | undefined;
  /** Patient only: all my appointments (upcoming / past). */
  MyAppointments: { tab?: 'upcoming' | 'past' } | undefined;
  /** Patient only: one prescription (the Prescriptions tab lists them all). */
  Prescription: { prescriptionId: number };
  /** Assistant only: book a patient into a doctor's free slot (mobile + name). */
  DeskBooking: undefined;
  /** Doctor + assistant: register a new patient (covers the tab bar). */
  AddPatient: undefined;
  /** Doctor only: add a doctor or an assistant to the facility. */
  AddStaff: undefined;
  /** Doctor only: write the prescription during the consultation. */
  Prescribe: { appointmentId: number; visitId?: number };
  /** Doctor only: "Visit completed" summary, then call the next patient. */
  VisitDone: { visitId: number };
  /** Doctor only: one patient's history (prescriptions, visits, reports). */
  PatientRecord: { patientId: number };
  /** Doctor only: one visit from the record's Visits tab, the whole day. */
  VisitDetail: { patientId: number; visitId: number; patientName?: string };
};

export type DoctorTabParamList = {
  Home: undefined;
  /** Today's patients; `filter` = a stat card tapped on Home (each tap applies it again). */
  Patients: { filter: PatientFilter } | undefined;
  Schedule: undefined;
  Profile: undefined;
};

export type AssistantTabParamList = {
  Desk: undefined;
  Tokens: undefined;
  Bookings: undefined;
  Patients: undefined;
};

export type PatientTabParamList = {
  Home: undefined;
  Book: undefined;
  MyToken: undefined;
  Prescriptions: undefined;
};
