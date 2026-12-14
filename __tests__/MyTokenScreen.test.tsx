/**
 * @format
 */

import React from 'react';
import { Alert } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import * as myApi from '../src/api/myAppointments';
import MyTokenScreen from '../src/screens/patient/MyTokenScreen';
import { NOW, myAppointment, myDetail } from '../test-utils/fixtures';
import { flush, mount, pinDate, unmountAll } from '../test-utils/render';

jest.mock('../src/api/myAppointments', () => ({
  listMyAppointments: jest.fn(),
  getMyAppointment: jest.fn(),
  cancelMyAppointment: jest.fn(),
  checkInMyAppointment: jest.fn(),
}));

const api = myApi as unknown as Record<string, jest.Mock>;

beforeEach(() => {
  pinDate(NOW);
  api.listMyAppointments
    .mockReset()
    .mockResolvedValue([
      myAppointment(30, { opdDate: '2026-11-25' }),
      myAppointment(13),
    ]);
  api.getMyAppointment.mockReset().mockResolvedValue(myDetail(13));
  api.cancelMyAppointment.mockReset();
  api.checkInMyAppointment.mockReset();
});

afterEach(async () => {
  await unmountAll();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function renderToken(params?: { appointmentId?: number }) {
  const navigation = { goBack: jest.fn(), replace: jest.fn() };
  return mount(
    <MyTokenScreen
      navigation={navigation as never}
      route={{ key: 'TokenStatus', name: 'TokenStatus', params } as never}
    />,
  ).then(s => ({ ...s, navigation }));
}

test("tracks today's appointment: token, estimate, people ahead, progress", async () => {
  const s = await renderToken();
  expect(api.listMyAppointments).toHaveBeenCalledWith('upcoming');
  expect(api.getMyAppointment).toHaveBeenCalledWith(13); // today's, not the 25th
  expect(s.textIn('token-value')).toBe('A-13');
  expect(s.textIn('token-headline')).toBe('NOT ARRIVED YET');
  expect(s.textIn('stat-eta')).toBe('10:50 AM');
  expect(s.textIn('stat-ahead')).toBe('2');
  expect(s.textIn('stat-position')).toBe('#2');
  expect(s.textIn('token-banner')).toContain(
    'Check in when you reach the clinic.',
  );
  expect(s.allText()).toContain(
    'Dr. Sarah Johnson · Room 103 · Sunrise Clinic',
  );
  expect(s.allText()).toContain('Wed, 18 Nov · APT-20261118-013');
  expect(s.textIn('step-checked_in')).toContain(
    'Check in when you arrive',
  );
  expect(s.exists('cancel-appointment')).toBe(true);
});

test('opens a given appointment without searching the list', async () => {
  await renderToken({ appointmentId: 30 });
  expect(api.listMyAppointments).not.toHaveBeenCalled();
  expect(api.getMyAppointment).toHaveBeenCalledWith(30);
});

test('refresh shows "Your turn is next" when the queue reaches you', async () => {
  const s = await renderToken();
  api.getMyAppointment.mockResolvedValue(
    myDetail(13, {
      status: 'checked_in',
      queueStatus: {
        position: 1,
        peopleAhead: 1,
        estimatedTime: '10:40',
        estimatedTimeLabel: '10:40 AM',
        upNext: true,
        inRoom: false,
        late: false,
      },
    }),
  );
  await s.press('refresh');
  expect(s.textIn('token-banner')).toContain('Your turn is next');
  expect(s.textIn('token-banner')).toContain(
    "Please proceed to the doctor's cabin · Dr. Sarah Johnson · Room 103.",
  );
  expect(s.textIn('token-headline')).toBe("YOU'RE NEXT");
});

test('shows the live queue around me: tokens only, me highlighted', async () => {
  const row = (
    token: string,
    status: 'with_doctor' | 'next' | 'waiting',
    statusLabel: string,
    who: 'patient' | 'you' | 'after_you',
  ) => ({ token, status, statusLabel, who });
  api.getMyAppointment.mockResolvedValue(
    myDetail(13, {
      status: 'checked_in',
      liveQueue: {
        nowServing: 'A-8',
        rows: [
          row('A-8', 'with_doctor', 'With doctor', 'patient'),
          row('A-9', 'next', 'Next', 'patient'),
          row('A-12', 'waiting', 'Waiting', 'patient'),
          row('A-13', 'waiting', 'Waiting', 'you'),
          row('A-14', 'waiting', 'Waiting', 'after_you'),
        ],
        hiddenAhead: 2,
      },
    }),
  );
  const s = await renderToken();
  expect(s.textIn('live-queue')).toContain('Live queue · Room 103');
  // (the test helper puts each <Text> on its own line)
  expect(s.textIn('live-now-serving')).toBe('Now: \nA-8');
  expect(s.textIn('live-row-A-8')).toBe('A-8\nPatient\nWith doctor');
  expect(s.textIn('live-row-A-9')).toBe('A-9\nPatient\nNext');
  expect(s.textIn('live-row-A-13')).toBe('A-13\nYou\nWaiting');
  expect(s.textIn('live-row-A-14')).toBe('A-14\nAfter you\nWaiting');
  // a long line is folded after the 2nd row
  expect(s.textIn('live-more')).toContain('2 more patients');
  const text = s.textIn('live-queue');
  expect(text.indexOf('A-9')).toBeLessThan(text.indexOf('2 more'));
  expect(text.indexOf('2 more')).toBeLessThan(text.indexOf('A-12'));
  expect(s.textIn('queue-note')).toBe(
    "We'll notify you when 1 patient is ahead.",
  );
});

test('no live queue (another day / older server): shows the slot card', async () => {
  const s = await renderToken();
  expect(s.exists('live-queue')).toBe(false);
  expect(s.textIn('queue-note')).toBe(
    'Check in when you arrive to keep your place.',
  );
  // older server: no "I've arrived" either
  expect(s.exists('i-have-arrived')).toBe(false);
});

test('"I\'ve arrived": asks first, then checks me in and I wait to be called', async () => {
  const alert = jest.spyOn(Alert, 'alert');
  api.getMyAppointment.mockResolvedValue(
    myDetail(13, {
      selfCheckIn: { open: true, opensAt: '09:30', opensAtLabel: '9:30 AM' },
    }),
  );
  api.checkInMyAppointment.mockResolvedValue(
    myDetail(13, {
      status: 'checked_in',
      statusLabel: 'Waiting',
      selfCheckIn: null,
    }),
  );
  const s = await renderToken();
  expect(s.textIn('arrive-hint')).toBe(
    'Tap when you reach the clinic. The desk can also check you in.',
  );
  await s.press('i-have-arrived');
  expect(alert.mock.calls[0][0]).toBe('Are you at Sunrise Clinic?');
  const buttons = alert.mock.calls[0][2] as {
    text: string;
    onPress?: () => Promise<void>;
  }[];
  expect(buttons.map(b => b.text)).toEqual(['Not yet', "Yes, I'm here"]);
  expect(api.checkInMyAppointment).not.toHaveBeenCalled();
  await ReactTestRenderer.act(async () => {
    await buttons[1].onPress?.();
  });
  await flush();
  expect(api.checkInMyAppointment).toHaveBeenCalledWith(13);
  expect(s.textIn('token-headline')).toBe('WAITING · CHECKED IN');
  expect(s.exists('i-have-arrived')).toBe(false);
  expect(s.exists('cancel-appointment')).toBe(false);
});

test('"I\'ve arrived" opens an hour before the slot', async () => {
  api.getMyAppointment.mockResolvedValue(
    myDetail(13, {
      selfCheckIn: { open: false, opensAt: '09:30', opensAtLabel: '9:30 AM' },
    }),
  );
  const s = await renderToken();
  expect(s.isDisabled('i-have-arrived')).toBe(true);
  expect(s.textIn('arrive-hint')).toBe(
    'You can check in from 9:30 AM, an hour before your appointment.',
  );
});

test('"I\'ve arrived" failing says so and reloads', async () => {
  const alert = jest.spyOn(Alert, 'alert');
  const { ApiError } = jest.requireActual('../src/api/client');
  api.getMyAppointment.mockResolvedValue(
    myDetail(13, {
      selfCheckIn: { open: true, opensAt: '09:30', opensAtLabel: '9:30 AM' },
    }),
  );
  api.checkInMyAppointment.mockRejectedValue(
    new ApiError(
      'You can check in from 9:30 AM, an hour before your appointment',
      400,
      'CHECK_IN_TOO_EARLY',
    ),
  );
  const s = await renderToken();
  await s.press('i-have-arrived');
  const buttons = alert.mock.calls[0][2] as {
    onPress?: () => Promise<void>;
  }[];
  const loads = api.getMyAppointment.mock.calls.length;
  await ReactTestRenderer.act(async () => {
    await buttons[1].onPress?.();
  });
  await flush();
  expect(alert.mock.calls[1][0]).toBe('Could not check in');
  expect(alert.mock.calls[1][1]).toContain('an hour before your appointment');
  expect(api.getMyAppointment.mock.calls.length).toBeGreaterThan(loads);
});

test('moved for being late: says so, with the new estimated time', async () => {
  api.getMyAppointment.mockResolvedValue(
    myDetail(13, {
      slotTime: '11:00',
      slotLabel: '11:00 AM',
      originalSlotTime: '10:30',
      queueStatus: {
        position: 3,
        peopleAhead: 3,
        estimatedTime: '11:05',
        estimatedTimeLabel: '11:05 AM',
        upNext: false,
        inRoom: false,
        late: false,
      },
    }),
  );
  const s = await renderToken();
  expect(s.textIn('token-banner')).toContain('Your time has moved');
  expect(s.textIn('token-banner')).toContain('moved to 11:00 AM');
  expect(s.textIn('stat-eta')).toBe('11:05 AM');
  expect(s.textIn('booked-time')).toBe(
    'Booked for 10:30 AM · moved to 11:00 AM',
  );
});

test('shows the time I booked as well as the estimated time', async () => {
  api.getMyAppointment.mockResolvedValue(myDetail(13));
  const s = await renderToken();
  expect(s.textIn('booked-time')).toBe('Booked for 10:30 AM');
  expect(s.textIn('stat-eta')).toBe('10:50 AM');
});

test('cancel asks first, then shows the cancelled appointment', async () => {
  const alert = jest.spyOn(Alert, 'alert');
  api.cancelMyAppointment.mockResolvedValue(
    myDetail(13, {
      status: 'cancelled',
      statusLabel: 'Cancelled',
      queueStatus: null,
    }),
  );
  const s = await renderToken();
  await s.press('cancel-appointment');
  const buttons = alert.mock.calls[0][2] as {
    text: string;
    onPress?: () => void;
  }[];
  expect(alert.mock.calls[0][0]).toBe('Cancel appointment?');
  expect(buttons.map(b => b.text)).toEqual(['Keep it', 'Cancel appointment']);
  await ReactTestRenderer.act(async () => {
    buttons[1].onPress?.();
  });
  await flush();
  expect(api.cancelMyAppointment).toHaveBeenCalledWith(13);
  expect(s.textIn('token-banner')).toContain('Appointment cancelled');
  expect(s.exists('cancel-appointment')).toBe(false);
});

test('no upcoming visit: offers to book', async () => {
  api.listMyAppointments.mockResolvedValue([
    myAppointment(5, { status: 'completed' }),
  ]);
  const s = await renderToken();
  expect(s.textIn('no-token')).toContain('No upcoming visit');
  await s.press('book-now');
  expect(s.navigation.replace).toHaveBeenCalledWith('BookAppointment');
  await s.press('see-past');
  expect(s.navigation.replace).toHaveBeenCalledWith('MyAppointments', {
    tab: 'past',
  });
});

test('load failure offers "Try again"', async () => {
  const { ApiError } = jest.requireActual('../src/api/client');
  api.listMyAppointments.mockRejectedValueOnce(
    new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
  );
  const s = await renderToken();
  expect(s.textIn('token-error')).toContain("Can't reach the server.");
  await s.press('token-error-retry');
  expect(s.textIn('token-value')).toBe('A-13');
});
