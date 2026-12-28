// Patient app: my appointments and the live status of one (queue position,
// estimated time, "your turn is next").

import { apiRequest } from './client';
import type { AppointmentStatus } from './queue';

export type MyAppointment = {
  id: number;
  appointmentCode: string;
  /** "YYYY-MM-DD" */
  opdDate: string;
  /** "HH:mm" */
  slotTime: string | null;
  slotLabel: string | null;
  /** The slot first booked, when the queue moved me for being late. */
  originalSlotTime: string | null;
  token: { number: number; label: string } | null;
  status: AppointmentStatus;
  statusLabel: string;
  reason: string | null;
  patient: { id: number; fullName: string };
  doctor: {
    id: number;
    fullName: string;
    opdRoom: string | null;
    /** Profile photo; null or missing: none. */
    photoPath?: string | null;
  };
  facility: { id: number; name: string };
  department: { id: number | null; name: string | null };
  /** The visit, once the doctor has started it (its prescription photos); null before (an older server leaves it out). */
  visitId?: number | null;
};

export type QueueStatus = {
  /** 1 = up next; null when not in the line (e.g. late). */
  position: number | null;
  peopleAhead: number | null;
  /** "HH:mm" */
  estimatedTime: string | null;
  /** "10:45 AM" */
  estimatedTimeLabel: string | null;
  upNext: boolean;
  inRoom: boolean;
  /** Missed slot + grace and not checked in yet. */
  late: boolean;
};

/** One token in the live queue (no names: other patients show as "Patient"). */
export type LiveQueueRow = {
  token: string | null;
  status: 'with_doctor' | 'called' | 'next' | 'waiting' | 'not_arrived';
  /** "With doctor", "Next", "Waiting"… */
  statusLabel: string;
  who: 'patient' | 'you' | 'after_you';
};

/** Today's queue of the doctor around me. */
export type LiveQueue = {
  /** Token in the room, e.g. "A-8". */
  nowServing: string | null;
  rows: LiveQueueRow[];
  /** Patients left out of a long line, between the 2nd and 3rd row. */
  hiddenAhead: number;
};

export type StatusStep = {
  /** The server sends the first four; the app adds "completed". */
  key: 'booked' | 'confirmed' | 'checked_in' | 'in_consultation' | 'completed';
  label: string;
  at: string | null;
  done: boolean;
};

export type TimelineEvent = {
  id: number;
  /** e.g. "moved_late", "reinserted", "called" */
  event: string;
  label: string;
  note: string | null;
  at: string;
};

export type MyAppointmentDetail = MyAppointment & {
  /** null once seen / closed (or before confirmation). */
  queueStatus: QueueStatus | null;
  /** Today, while I'm in the line; null otherwise (missing from older servers). */
  liveQueue?: LiveQueue | null;
  /**
   * The "I've arrived" button: today's booked appointment, not checked in
   * yet. Opens an hour before the slot. null otherwise.
   */
  selfCheckIn?: {
    open: boolean;
    /** "HH:mm" */
    opensAt: string;
    /** "3:00 PM" */
    opensAtLabel: string;
  } | null;
  /** When the doctor completed the visit (ISO); null until then. */
  completedAt?: string | null;
  steps: StatusStep[];
  timeline: TimelineEvent[];
};

/** `data` is the list (paging info is in the envelope's `meta`). */
export const listMyAppointments = (tab: 'upcoming' | 'past' = 'upcoming') =>
  apiRequest<MyAppointment[]>(`/me/appointments?tab=${tab}&limit=20`);

export const getMyAppointment = (id: number) =>
  apiRequest<MyAppointmentDetail>(`/me/appointments/${id}`);

export const cancelMyAppointment = (id: number, reason?: string) =>
  apiRequest<MyAppointmentDetail>(`/me/appointments/${id}/cancel`, {
    method: 'POST',
    body: reason ? { reason } : {},
  });

/** "I've arrived": I'm at the clinic (same as the desk's Check in). */
export const checkInMyAppointment = (id: number) =>
  apiRequest<MyAppointmentDetail>(`/me/appointments/${id}/check-in`, {
    method: 'POST',
    body: {},
  });
