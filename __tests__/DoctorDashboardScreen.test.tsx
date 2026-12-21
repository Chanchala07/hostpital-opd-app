/**
 * @format
 */

import React from 'react';
import { Alert, type AlertButton } from 'react-native';
import { AuthContext } from '../src/auth/AuthContext';
import * as queueApi from '../src/api/queue';
import DoctorDashboardScreen from '../src/screens/doctor/DoctorDashboardScreen';
import { NOW, johnsonQueue } from '../test-utils/fixtures';
import { flush, mount, pinDate, unmountAll } from '../test-utils/render';
import ReactTestRenderer from 'react-test-renderer';

jest.mock('../src/api/queue', () => ({
  getQueue: jest.fn(),
  callNext: jest.fn(),
  recall: jest.fn(),
  startConsultation: jest.fn(),
  getVisitId: jest.fn(),
  completeVisit: jest.fn(),
  setAvailability: jest.fn(),
  checkIn: jest.fn(),
  skip: jest.fn(),
}));

const api = queueApi as unknown as Record<string, jest.Mock>;

const doctor = {
  id: '2',
  name: 'Dr. Sarah Johnson',
  email: 'sarah.johnson@swapinfotech.com',
  mobile: '9876500002',
  role: 'doctor' as const,
};

/** A-13 (waiting) has been called in; nobody is in consultation. */
function calledQueue() {
  const q = johnsonQueue();
  const called = { ...q.waiting[0], status: 'called' as const };
  return {
    ...q,
    nowServing: { ...called, startedMinutesAgo: null },
    waiting: [],
    stats: { ...q.stats, waiting: 0 },
  };
}

/** Room free, A-13 waiting. */
function freeRoomQueue() {
  return { ...johnsonQueue(), nowServing: null };
}

beforeEach(() => {
  pinDate(NOW);
  for (const fn of Object.values(api)) {
    if (typeof fn === 'function' && 'mockReset' in fn) {
      fn.mockReset();
    }
  }
  api.getQueue.mockResolvedValue(johnsonQueue());
});

afterEach(async () => {
  await unmountAll();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function renderHome() {
  const navigate = jest.fn();
  const s = await mount(
    <AuthContext.Provider
      value={{
        user: doctor,
        signIn: jest.fn(),
        signUp: jest.fn(),
        setFirstPassword: jest.fn(),
        signOut: jest.fn(),
        updateUser: jest.fn(),
      }}
    >
      <DoctorDashboardScreen
        navigation={{ navigate, addListener: () => () => {} } as never}
        route={{ key: 'Home', name: 'Home' } as never}
      />
    </AuthContext.Provider>,
  );
  return { ...s, navigate };
}

test("shows today's live queue: patient inside, stats and the line", async () => {
  const s = await renderHome();
  expect(api.getQueue).toHaveBeenCalledWith();
  const text = s.allText();
  expect(text).toContain('09:00 AM – 01:00 PM');
  expect(text).toContain('Room 103 · General Medicine');
  expect(s.textIn('room-token')).toBe('A-11');
  expect(text).toContain('Rohit Kulkarni');
  expect(text).toContain('Started 5 min ago');
  expect(text).toContain('Last visit: ');
  expect(text).toContain('Migraine on Wed, 12 Aug — Naproxen 250 mg');
  expect(text).toMatch(/Today\n6\nappointments/);
  expect(text).toMatch(/Not arrived\n3\n1 late/);
  expect(text).toContain('1 of 6 seen');
  expect(text).toContain('Expected to finish by 11:10 AM');
  // Up next: A-13 (arrived, next), A-14 (not arrived), A-15.
  expect(s.textIn('up-next-13')).toMatch(
    /A-13[\s\S]*est\. 10:40 AM[\s\S]*Next/,
  );
  // Not arrived yet: the doctor can check them in from here.
  expect(s.textIn('up-next-14')).toContain('Check in');
  expect(s.exists('check-in-14')).toBe(true);
  expect(s.exists('check-in-13')).toBe(false); // already waiting
});

test('"Check in" on Up next: the patient arrives and joins the waiting line', async () => {
  const s = await renderHome();
  const arrived = johnsonQueue();
  arrived.line = arrived.line.map(e =>
    e.id === 14 ? { ...e, status: 'checked_in', arrived: true } : e,
  );
  api.checkIn.mockResolvedValue({ data: {}, message: 'Checked in' });
  api.getQueue.mockResolvedValue(arrived);

  await s.press('check-in-14');
  expect(api.checkIn).toHaveBeenCalledWith(14);
  expect(api.getQueue).toHaveBeenCalledTimes(2); // refreshed after
  expect(s.exists('check-in-14')).toBe(false);
  expect(s.textIn('up-next-14')).toContain('Waiting');
});

test('a failed check-in says why and keeps the button', async () => {
  const { ApiError } = jest.requireActual('../src/api/client');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  api.checkIn.mockRejectedValue(
    new ApiError('Only on the appointment day', 400, 'NOT_TODAY'),
  );
  const s = await renderHome();
  await s.press('check-in-14');
  expect(alert).toHaveBeenCalledWith(
    'Could not update',
    'Only on the appointment day',
  );
  expect(s.exists('check-in-14')).toBe(true);
  alert.mockRestore();
});

test('finishing a visit: the diagnosis is optional; completes and calls next', async () => {
  api.getVisitId.mockResolvedValue(77);
  api.completeVisit.mockResolvedValue({
    data: { calledNext: null, callNextError: null },
    message: 'Consultation completed',
  });
  const s = await renderHome();
  // After an app restart the visit id isn't known yet: the screen looks it up.
  await s.press('prescribe');
  expect(s.navigate).toHaveBeenCalledWith('Prescribe', {
    appointmentId: 11,
    visitId: undefined,
  });

  await s.press('visit-complete');
  expect(s.byId('diagnosis-input').props.placeholder).toBe(
    'Diagnosis (optional), e.g. Viral fever',
  );
  // One letter is too short for the server…
  await s.type('diagnosis-input', 'x');
  await s.press('complete-call-next');
  expect(s.textIn('diagnosis-error')).toBe(
    'Enter at least 2 characters, or leave it blank.',
  );
  expect(api.completeVisit).not.toHaveBeenCalled();

  // …but blank is fine: no diagnosis is sent.
  await s.type('diagnosis-input', '  ');
  expect(s.exists('diagnosis-error')).toBe(false);
  await s.press('complete-call-next');
  expect(api.getVisitId).toHaveBeenCalledWith(11);
  expect(api.completeVisit).toHaveBeenCalledWith(77, { callNext: true });
  // Next patient already called: stays on the dashboard.
  expect(s.navigate).not.toHaveBeenCalledWith('VisitDone', expect.anything());
});

test('a called patient: Start opens the visit, and its id is used to finish', async () => {
  api.getQueue.mockResolvedValue(calledQueue());
  api.startConsultation.mockResolvedValue({
    data: { visitId: 91, appointment: {} },
    message: 'Consultation started',
  });
  api.completeVisit.mockResolvedValue({
    data: { calledNext: null, callNextError: null },
    message: 'Consultation completed',
  });
  const s = await renderHome();
  expect(s.allText()).toContain('CALLED IN');
  expect(s.exists('recall')).toBe(true);

  // After Start the server says A-13 is in consultation.
  api.getQueue.mockResolvedValue({
    ...calledQueue(),
    nowServing: {
      ...calledQueue().nowServing,
      status: 'in_consultation',
      startedMinutesAgo: 0,
    },
  });
  await s.press('start-consultation');
  expect(api.startConsultation).toHaveBeenCalledWith(13);
  expect(s.allText()).toContain('Started just now');

  // "Prescribe" opens the prescription for this visit.
  await s.press('prescribe');
  expect(s.navigate).toHaveBeenCalledWith('Prescribe', {
    appointmentId: 13,
    visitId: 91,
  });

  await s.press('visit-complete');
  await s.type('diagnosis-input', 'Bronchitis');
  await s.press('complete-only');
  expect(api.getVisitId).not.toHaveBeenCalled();
  expect(api.completeVisit).toHaveBeenCalledWith(91, {
    diagnosis: 'Bronchitis',
    callNext: false,
  });
  // "Complete" opens the "Visit completed" summary.
  expect(s.navigate).toHaveBeenCalledWith('VisitDone', { visitId: 91 });
});

test('room free: "Call next patient"; on break it is disabled', async () => {
  api.getQueue.mockResolvedValue(freeRoomQueue());
  api.callNext.mockResolvedValue({ data: {}, message: 'A-13 called' });
  api.setAvailability.mockResolvedValue({ data: null, message: 'OK' });
  const s = await renderHome();
  expect(s.allText()).toContain('Your room is free. 1 waiting.');
  await s.press('call-next');
  expect(api.callNext).toHaveBeenCalledWith();

  // The refetch after the toggle says the doctor is on break.
  api.getQueue.mockResolvedValue({
    ...freeRoomQueue(),
    doctor: {
      ...freeRoomQueue().doctor,
      availability: { status: 'on_break', label: 'On break' },
    },
  });
  await s.press('availability-toggle');
  expect(api.setAvailability).toHaveBeenCalledWith(2, 'on_break');
  expect(s.isDisabled('call-next')).toBe(true);
  expect(s.allText()).toContain("You're on break.");

  await s.press('availability-toggle');
  expect(api.setAvailability).toHaveBeenLastCalledWith(2, 'available');
});

describe('"Call next patient" with someone in the room', () => {
  test('in consultation: finish the visit first, then the next is called', async () => {
    api.getVisitId.mockResolvedValue(77);
    api.completeVisit.mockResolvedValue({
      data: { calledNext: null, callNextError: null },
      message: 'Consultation completed',
    });
    const s = await renderHome(); // A-11 with the doctor, A-13 waiting
    expect(s.textIn('call-next')).toBe('Call next patient · A-13');
    expect(s.isDisabled('call-next')).toBe(false);

    await s.press('call-next');
    // One patient in the room at a time: the "Finish visit" sheet opens.
    expect(s.allText()).toContain('Finish visit · A-11 Rohit Kulkarni');
    expect(api.callNext).not.toHaveBeenCalled();
    await s.type('diagnosis-input', 'Tension headache');
    await s.press('complete-call-next');
    expect(api.completeVisit).toHaveBeenCalledWith(77, {
      diagnosis: 'Tension headache',
      callNext: true,
    });
  });

  test('called but not in yet: asks, skips them back, calls the next', async () => {
    const q = johnsonQueue();
    const kunal = q.items.find(c => c.id === 14)!;
    api.getQueue.mockResolvedValue({
      ...q,
      nowServing: { ...kunal, status: 'called', startedMinutesAgo: null },
    });
    api.skip.mockResolvedValue({ data: {}, message: 'A-14 moved back' });
    api.callNext.mockResolvedValue({ data: {}, message: 'A-13 called' });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const s = await renderHome();
    expect(s.allText()).toContain('CALLED IN');

    await s.press('call-next');
    expect(alert).toHaveBeenCalledWith(
      'Call the next patient?',
      "A-14 Kunal Shah hasn't come in yet. They'll go back to the waiting list, after the others.",
      expect.any(Array),
    );
    const buttons = alert.mock.calls[0][2] as AlertButton[];
    expect(buttons.map(b => b.text)).toEqual(['Cancel', 'Skip & call next']);
    expect(api.skip).not.toHaveBeenCalled(); // nothing until confirmed

    await ReactTestRenderer.act(async () => {
      buttons[1].onPress?.();
    });
    await flush();
    expect(api.skip).toHaveBeenCalledWith(14);
    expect(api.callNext).toHaveBeenCalledWith();
    expect(api.skip.mock.invocationCallOrder[0]).toBeLessThan(
      api.callNext.mock.invocationCallOrder[0],
    );
  });

  test('disabled when no one else is waiting', async () => {
    api.getQueue.mockResolvedValue(calledQueue()); // A-13 called, none waiting
    const s = await renderHome();
    expect(s.textIn('call-next')).toBe('Call next patient');
    expect(s.isDisabled('call-next')).toBe(true);
  });
});

test('"No one is waiting" when the server has nobody to call', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  api.getQueue.mockResolvedValue(freeRoomQueue());
  api.callNext.mockResolvedValue({ data: null, message: 'No one is waiting' });
  const s = await renderHome();
  await s.press('call-next');
  expect(alert).toHaveBeenCalledWith('No one is waiting', 'No one is waiting');
});

test('"Full history" opens the record of the patient in the room', async () => {
  const s = await renderHome();
  await s.press('open-record');
  // A-11 Rohit Kulkarni is in the room (patient 111).
  expect(s.navigate).toHaveBeenCalledWith('PatientRecord', { patientId: 111 });
});

test("each stat card opens today's patients with that status", async () => {
  const s = await renderHome();
  // Same look and counts as before (Today 6 · Waiting 1 · Seen 1 · Not arrived 3).
  expect(s.textIn('stat-today')).toBe('Today\n6\nappointments');
  expect(s.textIn('stat-waiting')).toBe('Waiting\n1\nchecked in');
  expect(s.textIn('stat-seen')).toMatch(/^Seen\n1\nabout \d+ min each$/);
  expect(s.textIn('stat-not-arrived')).toMatch(/^Not arrived\n3\n/);

  for (const [card, filter] of [
    ['stat-today', 'all'],
    ['stat-waiting', 'waiting'],
    ['stat-seen', 'seen'],
    ['stat-not-arrived', 'not_arrived'],
  ]) {
    await s.press(card);
    expect(s.navigate).toHaveBeenLastCalledWith('Patients', { filter });
  }
  expect(
    s.renderer.root.findAllByProps({
      testID: 'stat-waiting',
      accessibilityRole: 'button',
      accessibilityLabel: 'Waiting: 1, checked in',
    }),
  ).not.toHaveLength(0);
});
