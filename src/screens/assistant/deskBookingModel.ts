// Assistant · Book appointment: which doctors (and clinics) the assistant can
// book for, the days offered, and what the patient popup checks.

import type { AssignedDoctor, StaffMe } from '../../api/profile';
import { dateParts, isSameDay } from '../../utils/format';

export type DoctorOption = {
  /** "facilityId:doctorId": the same doctor at two clinics is two options. */
  key: string;
  doctorId: number;
  /** undefined: the clinic the assistant is working in now. */
  facilityId?: number;
  clinicName: string;
  name: string;
  department: string | null;
  room: string | null;
};

/** Every doctor the assistant books for, once per clinic. */
export function doctorOptionsOf(me: StaffMe): DoctorOption[] {
  const list: DoctorOption[] = [];
  const add = (
    d: AssignedDoctor,
    facilityId: number | undefined,
    clinic: string,
  ) => {
    const key = `${facilityId ?? 'here'}:${d.id}`;
    if (!list.some(o => o.key === key)) {
      list.push({
        key,
        doctorId: d.id,
        facilityId,
        clinicName: clinic,
        name: d.fullName,
        department: d.departmentName ?? null,
        room: d.opdRoom ?? null,
      });
    }
  };
  for (const clinic of me.assistant?.facilities ?? []) {
    clinic.doctors.forEach(d => add(d, clinic.id, clinic.name));
  }
  // Older servers: only the doctors at the clinic the assistant works in.
  if (list.length === 0) {
    (me.assistant?.doctors ?? []).forEach(d =>
      add(d, me.facility?.id, me.facility?.name ?? ''),
    );
  }
  return list;
}

/** Doctors whose name, department or clinic contains the search text. */
export function searchDoctorOptions(options: DoctorOption[], search: string) {
  const q = search.trim().toLowerCase();
  if (!q) {
    return options;
  }
  return options.filter(o =>
    [o.name, o.department, o.clinicName, o.room]
      .filter(Boolean)
      .some(text => String(text).toLowerCase().includes(q)),
  );
}

/** Day buttons: today and the next days. */
export const DAYS_OFFERED = 7;

export function nextDays(today: Date, count = DAYS_OFFERED): Date[] {
  return Array.from(
    { length: count },
    (_, i) =>
      new Date(today.getFullYear(), today.getMonth(), today.getDate() + i),
  );
}

/** "Today", "Tomorrow", else "Fri 12". */
export function dayButtonLabel(date: Date, today: Date): string {
  if (isSameDay(date, today)) {
    return 'Today';
  }
  const tomorrow = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 1,
  );
  if (isSameDay(date, tomorrow)) {
    return 'Tomorrow';
  }
  const { weekday, day } = dateParts(date);
  return `${weekday} ${day}`;
}

/** Ignores capitals and extra spaces, like the server does. */
export const normalName = (name: string) =>
  name.trim().replace(/\s+/g, ' ').toLowerCase();

export const sameName = (a: string, b: string) =>
  normalName(a) === normalName(b);

export const NAME_MIN = 2;
export const NAME_MAX = 120;

export function patientNameError(name: string): string | undefined {
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) {
    return "Enter the patient's name.";
  }
  if (clean.length < NAME_MIN) {
    return 'Name must be at least 2 characters.';
  }
  if (clean.length > NAME_MAX) {
    return 'Name must be at most 120 characters.';
  }
  return undefined;
}

/** Booking errors that mean "pick another slot": reload the day's slots. */
export const SLOT_PROBLEMS = new Set([
  'SLOT_FULL',
  'SLOT_PAST',
  'SLOT_INVALID',
  'NO_OPD_THIS_DAY',
  'DATE_PAST',
]);
