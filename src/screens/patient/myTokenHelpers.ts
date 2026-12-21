// What the patient's "My token" screen says, from GET /me/appointments/{id}.

import type {
  MyAppointment,
  MyAppointmentDetail,
  StatusStep,
} from '../../api/myAppointments';
import { formatSlotTime } from '../../utils/format';

const IN_QUEUE = ['called', 'in_consultation', 'checked_in'];
const OPEN = ['confirmed', 'pending'];

/**
 * The appointment to track: one already in the queue, else today's, else the
 * next upcoming one (the list comes in slot order).
 */
export function pickCurrent(
  list: MyAppointment[],
  todayIso: string,
): MyAppointment | null {
  return (
    list.find(a => IN_QUEUE.includes(a.status)) ??
    list.find(a => a.opdDate === todayIso && OPEN.includes(a.status)) ??
    list.find(a => a.opdDate >= todayIso && OPEN.includes(a.status)) ??
    null
  );
}

/**
 * A past appointment, as on the "Past" tab: closed (seen, cancelled, missed),
 * or an earlier day's that was never closed.
 */
export const isPastVisit = (a: MyAppointment, todayIso: string) =>
  !([...IN_QUEUE, ...OPEN].includes(a.status) && a.opdDate >= todayIso);

export type BannerTone = 'success' | 'info' | 'warning' | 'danger';

export type TokenView = {
  banner: { tone: BannerTone; title: string; body: string | null };
  /** Small caps line on the token card, e.g. "YOUR TURN IS NEXT". */
  headline: string;
  /** The time the patient booked, e.g. "10:30 AM" (null without a slot). */
  bookedTime: string | null;
  /** The slot the queue moved them to for being late; null if not moved. */
  movedTo: string | null;
  estimatedTime: string;
  ahead: string;
  position: string;
  /** Under "Your place in the queue". */
  queueNote: string;
  canCancel: boolean;
  /** The screen keeps refreshing while this is true. */
  live: boolean;
};

/**
 * "Visit progress": the server's steps (Booked → Confirmed → Checked in → In
 * consultation), then "Visit completed", which the server doesn't send. Its
 * time is the appointment's completedAt, else the "completed" timeline event.
 * A completed visit went through every step before it, even one the server
 * has no time for (e.g. completed without "Start consultation").
 */
export function progressSteps(a: MyAppointmentDetail): StatusStep[] {
  if (a.steps.some(s => s.key === 'completed')) {
    return a.steps; // a newer server sends it itself
  }
  if (a.status !== 'completed') {
    return [
      ...a.steps,
      { key: 'completed', label: 'Visit completed', at: null, done: false },
    ];
  }
  const at =
    a.completedAt ??
    [...a.timeline].reverse().find(e => e.event === 'completed')?.at ??
    null;
  return [
    ...a.steps.map(s => (s.done ? s : { ...s, done: true })),
    { key: 'completed', label: 'Visit completed', at, done: true },
  ];
}

/** "Room 103", whether the room is saved as "103" or "Room 103". */
export const roomName = (opdRoom: string | null) =>
  opdRoom ? `Room ${opdRoom.replace(/^room\s+/i, '')}` : null;

const roomOf = (a: MyAppointmentDetail) =>
  roomName(a.doctor.opdRoom) ?? "the doctor's cabin";

export function tokenView(a: MyAppointmentDetail, todayIso: string): TokenView {
  const q = a.queueStatus;
  const room = roomOf(a);
  const slot = a.slotLabel ?? (a.slotTime ? formatSlotTime(a.slotTime) : '—');
  const moved =
    a.originalSlotTime && a.slotTime && a.originalSlotTime !== a.slotTime
      ? formatSlotTime(a.originalSlotTime)
      : null;
  const isToday = a.opdDate === todayIso;

  const base: TokenView = {
    banner: { tone: 'success', title: 'Appointment confirmed', body: null },
    headline: a.statusLabel.toUpperCase(),
    bookedTime: moved ?? (a.slotLabel || a.slotTime ? slot : null),
    movedTo: moved ? slot : null,
    estimatedTime: q?.estimatedTimeLabel ?? slot,
    ahead: q?.peopleAhead != null ? String(q.peopleAhead) : '—',
    position: q?.position != null ? `#${q.position}` : '—',
    queueNote: '',
    canCancel: OPEN.includes(a.status),
    live: isToday && [...IN_QUEUE, ...OPEN].includes(a.status),
  };

  switch (a.status) {
    case 'pending':
      return {
        ...base,
        banner: {
          tone: 'info',
          title: 'Waiting for the clinic to confirm',
          body: "You'll get your token number when they confirm.",
        },
        headline: 'REQUEST SENT',
        queueNote: 'Your place in the queue shows once the clinic confirms.',
      };
    case 'called':
      return {
        ...base,
        banner: {
          tone: 'success',
          title: "It's your turn",
          body: `Please go in now · ${a.doctor.fullName} · ${room}.`,
        },
        headline: 'PLEASE GO IN',
        estimatedTime: 'Now',
        ahead: '0',
        queueNote: `Please go to ${room}.`,
      };
    case 'in_consultation':
      return {
        ...base,
        banner: { tone: 'success', title: 'With the doctor', body: null },
        headline: 'WITH DOCTOR',
        estimatedTime: 'Now',
        ahead: '0',
        queueNote: 'Your prescription will appear here after the visit.',
      };
    case 'completed':
      return {
        ...base,
        banner: { tone: 'success', title: 'Visit complete', body: null },
        headline: 'VISIT COMPLETE',
        estimatedTime: '—',
        queueNote: 'Your prescription is in the Prescriptions tab.',
      };
    case 'cancelled':
    case 'no_show':
    case 'declined':
      return {
        ...base,
        banner: {
          tone: 'danger',
          title: `Appointment ${a.statusLabel.toLowerCase()}`,
          body: 'Book again if you still need to see the doctor.',
        },
        estimatedTime: '—',
        queueNote: '',
      };
  }

  // Confirmed (booked) or checked in (waiting).
  if (q?.late) {
    return {
      ...base,
      banner: {
        tone: 'danger',
        title: 'You missed your slot',
        body: `Your ${slot} slot has passed. Check in when you arrive and you'll be put back in the queue.`,
      },
      headline: 'LATE',
      queueNote: "You're not in the queue until you check in.",
    };
  }
  if (q?.upNext) {
    return {
      ...base,
      banner: {
        tone: 'success',
        title: 'Your turn is next',
        body: `Please proceed to the doctor's cabin · ${a.doctor.fullName} · ${room}.`,
      },
      headline: "YOU'RE NEXT",
      queueNote: `Please wait near ${room}.`,
    };
  }
  if (moved) {
    return {
      ...base,
      banner: {
        tone: 'warning',
        title: 'Your time has moved',
        body: `You hadn't checked in by your ${moved} slot, so you were moved to ${slot}. Estimated time: ${base.estimatedTime}.`,
      },
      queueNote: 'Check in as soon as you arrive.',
    };
  }
  const arrived = a.status === 'checked_in';
  return {
    ...base,
    banner: {
      tone: 'success',
      title: 'Appointment confirmed',
      body: arrived
        ? null
        : isToday
        ? 'Check in when you reach the clinic.'
        : null,
    },
    headline: arrived
      ? 'WAITING · CHECKED IN'
      : isToday
      ? 'NOT ARRIVED YET'
      : 'CONFIRMED',
    queueNote: arrived
      ? "We'll notify you when 1 patient is ahead."
      : isToday
      ? 'Check in when you arrive to keep your place.'
      : `Your slot is ${slot}. Your place in the queue shows on the day.`,
  };
}
