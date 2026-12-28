import {
  isPastVisit,
  pickCurrent,
  progressSteps,
  tokenView,
} from '../src/screens/patient/myTokenHelpers';
import { TODAY, myAppointment, myDetail } from '../test-utils/fixtures';

describe('pickCurrent', () => {
  test('prefers one already in the queue, then today, then the next one', () => {
    const later = myAppointment(1, { opdDate: '2026-11-20' });
    const today = myAppointment(2);
    const waiting = myAppointment(3, { status: 'checked_in' });
    expect(pickCurrent([later, today, waiting], TODAY)?.id).toBe(3);
    expect(pickCurrent([later, today], TODAY)?.id).toBe(2);
    expect(pickCurrent([later], TODAY)?.id).toBe(1);
  });

  test('skips cancelled and finished visits', () => {
    expect(
      pickCurrent(
        [
          myAppointment(1, { status: 'cancelled' }),
          myAppointment(2, { status: 'completed' }),
        ],
        TODAY,
      ),
    ).toBeNull();
  });
});

describe('tokenView', () => {
  test('booked today, not here yet: estimate, people ahead, check in when they reach the clinic', () => {
    const v = tokenView(myDetail(1), TODAY);
    expect(v.headline).toBe('NOT ARRIVED YET');
    expect(v.banner).toMatchObject({
      tone: 'success',
      title: 'Appointment confirmed',
      body: 'Check in when you reach the clinic.',
    });
    expect(v).toMatchObject({
      estimatedTime: '10:50 AM',
      ahead: '2',
      position: '#2',
      canCancel: true,
      live: true,
    });
  });

  test('"Your turn is next. Please proceed to the doctor\'s cabin."', () => {
    const v = tokenView(
      myDetail(1, {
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
      TODAY,
    );
    expect(v.headline).toBe("YOU'RE NEXT");
    expect(v.banner.title).toBe('Your turn is next');
    expect(v.banner.body).toBe(
      "Please proceed to the doctor's room · Dr. Sarah Johnson.",
    );
  });

  test('moved for being late: the new estimated time', () => {
    const v = tokenView(
      myDetail(1, {
        slotTime: '11:00',
        slotLabel: '11:00 AM',
        originalSlotTime: '10:15',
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
      TODAY,
    );
    expect(v.banner).toMatchObject({
      tone: 'warning',
      title: 'Your time has moved',
      body: "You hadn't checked in by your 10:15 AM slot, so you were moved to 11:00 AM. Estimated time: 11:05 AM.",
    });
    // The booked time is the slot they picked, not the one they were moved to.
    expect(v).toMatchObject({ bookedTime: '10:15 AM', movedTo: '11:00 AM' });
  });

  test('booked time: the slot picked, apart from the estimate', () => {
    expect(tokenView(myDetail(1), TODAY)).toMatchObject({
      bookedTime: '10:30 AM',
      movedTo: null,
      estimatedTime: '10:50 AM',
    });
    const noSlot = myDetail(1, { slotTime: null, slotLabel: null });
    expect(tokenView(noSlot, TODAY).bookedTime).toBeNull();
  });

  test('late and not in the line: check in to get back in', () => {
    const v = tokenView(
      myDetail(1, {
        queueStatus: {
          position: null,
          peopleAhead: null,
          estimatedTime: null,
          estimatedTimeLabel: null,
          upNext: false,
          inRoom: false,
          late: true,
        },
      }),
      TODAY,
    );
    expect(v.headline).toBe('LATE');
    expect(v.banner.title).toBe('You missed your slot');
    expect(v.ahead).toBe('—');
  });

  test('called in, pending, completed and cancelled', () => {
    expect(tokenView(myDetail(1, { status: 'called' }), TODAY)).toMatchObject({
      headline: 'PLEASE GO IN',
      banner: { body: 'Please go in now · Dr. Sarah Johnson.' },
      queueNote: "Please go to the doctor's room.",
      estimatedTime: 'Now',
      canCancel: false,
    });
    expect(
      tokenView(
        myDetail(1, { status: 'pending', token: null, queueStatus: null }),
        TODAY,
      ).banner.title,
    ).toBe('Waiting for the clinic to confirm');
    expect(
      tokenView(myDetail(1, { status: 'completed', queueStatus: null }), TODAY),
    ).toMatchObject({ headline: 'VISIT COMPLETE', live: false });
    expect(
      tokenView(
        myDetail(1, {
          status: 'cancelled',
          statusLabel: 'Cancelled',
          queueStatus: null,
        }),
        TODAY,
      ).banner,
    ).toMatchObject({ tone: 'danger', title: 'Appointment cancelled' });
  });

  test('a later day: confirmed, not live', () => {
    const v = tokenView(myDetail(1, { opdDate: '2026-11-20' }), TODAY);
    expect(v).toMatchObject({ headline: 'CONFIRMED', live: false });
    expect(v.queueNote).toBe(
      'Your slot is 10:30 AM. Your place in the queue shows on the day.',
    );
  });
});

describe('progressSteps (Visit progress)', () => {
  const keys = (steps: ReturnType<typeof progressSteps>) =>
    steps.map(s => `${s.key}:${s.done ? 'done' : 'open'}`);

  test('"Visit completed" comes last, open until the doctor finishes', () => {
    const steps = progressSteps(myDetail(1, { status: 'checked_in' }));
    expect(keys(steps)).toEqual([
      'booked:done',
      'confirmed:done',
      'checked_in:done',
      'in_consultation:open',
      'completed:open',
    ]);
    expect(steps[4]).toEqual({
      key: 'completed',
      label: 'Visit completed',
      at: null,
      done: false,
    });
  });

  test('a completed visit: every step done, with the time it ended', () => {
    const steps = progressSteps(
      myDetail(1, {
        status: 'completed',
        completedAt: '2026-11-18T11:20:00.000Z',
      }),
    );
    // Check-in / consultation had no time saved, but they happened.
    expect(keys(steps).every(k => k.endsWith(':done'))).toBe(true);
    expect(steps[4].at).toBe('2026-11-18T11:20:00.000Z');

    // Older servers: the time from the "completed" timeline event.
    const fromTimeline = progressSteps(
      myDetail(1, {
        status: 'completed',
        timeline: [
          {
            id: 9,
            event: 'completed',
            label: 'Consultation completed',
            note: null,
            at: '2026-11-18T11:25:00.000Z',
          },
        ],
      }),
    );
    expect(fromTimeline[4].at).toBe('2026-11-18T11:25:00.000Z');
  });

  test('a server that sends the step itself is left as it is', () => {
    const a = myDetail(1);
    const own = [
      ...a.steps,
      {
        key: 'completed' as const,
        label: 'Completed',
        at: null,
        done: false,
      },
    ];
    expect(progressSteps({ ...a, steps: own })).toBe(own);
  });
});

describe('isPastVisit (as the "Past" tab)', () => {
  test('closed visits are past, any day', () => {
    for (const status of [
      'completed',
      'cancelled',
      'no_show',
      'declined',
    ] as const) {
      expect(isPastVisit(myAppointment(1, { status }), TODAY)).toBe(true);
    }
  });

  test('an earlier day that was never closed is past; today and later are not', () => {
    expect(
      isPastVisit(myAppointment(1, { opdDate: '2026-11-17' }), TODAY),
    ).toBe(true);
    expect(isPastVisit(myAppointment(1), TODAY)).toBe(false);
    expect(
      isPastVisit(myAppointment(1, { status: 'in_consultation' }), TODAY),
    ).toBe(false);
    expect(
      isPastVisit(
        myAppointment(1, { opdDate: '2026-11-20', status: 'pending' }),
        TODAY,
      ),
    ).toBe(false);
  });
});
