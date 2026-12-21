/**
 * @format
 */

import React from 'react';
import { Alert } from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import { ApiError } from '../src/api/client';
import * as historyApi from '../src/api/patientHistory';
import * as patientsApi from '../src/api/patients';
import type { RegisteredPatient } from '../src/api/patients';
import * as profileApi from '../src/api/profile';
import * as queueApi from '../src/api/queue';
import type { QueueSnapshot } from '../src/api/queue';
import { ALL_PATIENTS_SEARCH_DELAY_MS } from '../src/screens/common/AllPatientsList';
import PatientListScreen, {
  REGISTRY_SEARCH_DELAY_MS,
  type PatientListViewer,
} from '../src/screens/common/PatientListScreen';
import type { PatientFilter } from '../src/screens/common/patientListModel';
import {
  ASSISTANT_ME,
  DOCTOR_ME,
  NOW,
  johnsonQueue,
  mehtaQueue,
} from '../test-utils/fixtures';
import { flush, mount, pinDate, unmountAll } from '../test-utils/render';

jest.mock('../src/api/queue', () => ({
  getQueue: jest.fn(),
  checkIn: jest.fn(),
}));
jest.mock('../src/api/patients', () => ({ searchPatients: jest.fn() }));
jest.mock('../src/api/patientHistory', () => ({
  ...jest.requireActual('../src/api/patientHistory'),
  listClinicPatients: jest.fn(),
}));
jest.mock('../src/api/profile', () => ({
  ...jest.requireActual('../src/api/profile'),
  getMyProfile: jest.fn(),
}));

const getQueue = queueApi.getQueue as jest.Mock;
const checkIn = queueApi.checkIn as jest.Mock;
const searchPatients = patientsApi.searchPatients as jest.Mock;
const listClinicPatients = historyApi.listClinicPatients as jest.Mock;
const getMyProfile = profileApi.getMyProfile as jest.Mock;

/** Dr. Johnson's queue, with a desk booking and PT codes on two cards. */
function johnson(): QueueSnapshot {
  const q = johnsonQueue();
  q.items = q.items.map(c =>
    c.id === 14
      ? {
          ...c,
          isOnline: false,
          source: 'desk',
          sourceLabel: 'OPD desk',
          patient: {
            ...c.patient,
            patientCode: 'PT-20414',
            phone: '9800012345',
          },
        }
      : c,
  );
  return q;
}

function registered(
  id: number,
  fullName: string,
  over: Partial<RegisteredPatient> = {},
): RegisteredPatient {
  return {
    id,
    patientCode: `PT-${20000 + id}`,
    fullName,
    age: 29,
    gender: 'female',
    ageGender: '29 F',
    phone: '9811122233',
    lastVisitDate: null,
    visitCount: 0,
    ...over,
  };
}

beforeEach(() => {
  pinDate(NOW);
  getQueue
    .mockReset()
    .mockImplementation(async (doctorId?: number) =>
      doctorId === 3 ? mehtaQueue() : johnson(),
    );
  getMyProfile.mockReset().mockResolvedValue(DOCTOR_ME);
  searchPatients.mockReset().mockResolvedValue([]);
  checkIn.mockReset().mockResolvedValue({ data: {}, message: 'Checked in' });
  listClinicPatients.mockReset().mockResolvedValue([]);
});

afterEach(async () => {
  await unmountAll();
  jest.useRealTimers();
});

async function renderList(
  viewer: PatientListViewer,
  extra: {
    place?: string;
    onFocus?: (cb: () => void) => () => void;
    onAddPatient?: () => void;
    onOpenPatient?: (patientId: number) => void;
    show?: { filter: PatientFilter };
  } = {},
) {
  const onBack = jest.fn();
  const screen = await mount(
    <PatientListScreen viewer={viewer} onBack={onBack} {...extra} />,
  );
  await flush();
  const cards = () =>
    screen.ids(/^patient-\d+$/).map(id => id.replace('patient-', ''));
  const search = (text: string) => screen.type('patient-search', text);
  return { ...screen, onBack, cards, search };
}

/** Lets the registry search's typing pause pass. */
const waitForRegistry = async () => {
  await ReactTestRenderer.act(async () => {
    await new Promise<void>(r => setTimeout(r, REGISTRY_SEARCH_DELAY_MS + 20));
  });
  await flush();
};

test('a doctor sees today’s patients from their queue: in room, line, then seen', async () => {
  const s = await renderList('doctor');
  expect(getQueue).toHaveBeenCalledWith(undefined); // "my" queue
  expect(s.allText()).toContain('Today · Room 103 · 6 patients');
  expect(s.allText()).toMatch(
    /All\n6\nIn queue\n2\nWaiting\n1\nNot arrived\n3\nSeen\n1/,
  );
  // Line order: A-14 (2nd), A-15 (3rd), then A-12 who is late and out of line.
  expect(s.cards()).toEqual(['11', '13', '14', '15', '12', '10']);

  expect(s.textIn('patient-11')).toBe(
    [
      'RK',
      'Rohit Kulkarni',
      '34 M · 10:00 AM',
      'A-11',
      'Headache',
      'Last visit 12 Aug 2026 · Migraine',
      'In your room',
      'Online',
    ].join('\n'),
  );
  expect(s.textIn('patient-13')).toMatch(/Waiting\nWalk-in\nNew patient/);
  expect(s.textIn('patient-14')).toMatch(/Not arrived\nOPD desk\nNew patient/);
  expect(s.textIn('patient-12')).toMatch(
    /Not arrived\nLate · 20 min\nOnline\nNew patient/,
  );
  expect(s.textIn('patient-10')).toContain('Seen');
});

test('a doctor can check in patients who have not arrived (late ones too)', async () => {
  const s = await renderList('doctor');
  // A-14 and A-15 are booked, A-12 is late; A-11 is in the room, A-13 waits, A-10 is seen.
  expect(s.ids(/^check-in-\d+$/)).toEqual([
    'check-in-14',
    'check-in-15',
    'check-in-12',
  ]);
  expect(s.textIn('patient-14')).toMatch(/Not arrived[\s\S]*Check in$/);

  // Checked in: the server moves A-14 to the waiting line.
  getQueue.mockImplementation(async () => {
    const q = johnson();
    q.items = q.items.map(c =>
      c.id === 14 ? { ...c, status: 'checked_in' as const } : c,
    );
    return q;
  });
  const before = getQueue.mock.calls.length;
  await s.press('check-in-14');
  expect(checkIn).toHaveBeenCalledWith(14);
  expect(getQueue.mock.calls.length).toBe(before + 1);
  expect(s.exists('check-in-14')).toBe(false);
  expect(s.textIn('patient-14')).toContain('Waiting');
});

test('a failed check-in says why', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  checkIn.mockRejectedValue(
    new ApiError('Only on the appointment day', 400, 'NOT_TODAY'),
  );
  const s = await renderList('doctor');
  await s.press('check-in-14');
  expect(alert).toHaveBeenCalledWith(
    'Could not check in',
    'Only on the appointment day',
  );
  expect(s.exists('check-in-14')).toBe(true);
  alert.mockRestore();
});

test('the desk’s Patients list has no check-in (it checks in from Tokens)', async () => {
  getMyProfile.mockResolvedValue(ASSISTANT_ME);
  const s = await renderList('assistant', { place: 'Desk 1' });
  expect(s.ids(/^check-in-/)).toEqual([]);
});

test('card actions and the + (add patient) button are hidden for now', async () => {
  const onAddPatient = jest.fn();
  const s = await renderList('doctor', { onAddPatient });
  expect(s.exists('add-patient')).toBe(false);
  for (const action of ['edit', 'rx-list', 'last-rx', 'history']) {
    expect(s.exists(`${action}-11`)).toBe(false);
  }
  for (const label of ['Edit details', 'Rx list', 'Last Rx', 'History']) {
    expect(s.allText()).not.toContain(label);
  }
});

test('filters and search narrow today’s list', async () => {
  const s = await renderList('doctor');
  await s.press('filter-queue');
  expect(s.cards()).toEqual(['11', '13']);
  await s.press('filter-not_arrived');
  expect(s.cards()).toEqual(['14', '15', '12']);
  await s.press('filter-seen');
  expect(s.cards()).toEqual(['10']);
  await s.press('filter-all');

  await s.search('cough');
  expect(s.cards()).toEqual(['13']);
  expect(s.allText()).toMatch(/All\n1\nIn queue\n1/);
  await s.search('a-14');
  expect(s.cards()).toEqual(['14']);
  await s.search('pt-20414'); // patient code
  expect(s.cards()).toEqual(['14']);
  await s.search('98000'); // phone
  expect(s.cards()).toEqual(['14']);
  await s.search('xyz');
  expect(s.cards()).toEqual([]);
  expect(s.textIn('patients-empty')).toBe('No patients today match "xyz".');
});

test('searching also lists other registered patients not booked today', async () => {
  searchPatients.mockResolvedValue([
    registered(113, 'Priya Nair'), // already in today's list (A-13)
    registered(500, 'Priya Sharma', {
      visitCount: 3,
      lastVisitDate: '2026-09-02',
    }),
    registered(501, 'Priyanka Das'),
  ]);
  const s = await renderList('doctor');

  await s.search('p'); // too short to search the registry
  await waitForRegistry();
  expect(searchPatients).not.toHaveBeenCalled();
  expect(s.exists('registry')).toBe(false);

  await s.search('priya');
  expect(s.textIn('registry-note')).toBe('Searching all patients…');
  await waitForRegistry();
  expect(searchPatients).toHaveBeenCalledWith('priya');
  expect(s.cards()).toEqual(['13']);
  expect(s.ids(/^registered-/)).toEqual(['registered-500', 'registered-501']);
  expect(s.textIn('registered-500')).toBe(
    [
      'PS',
      'Priya Sharma',
      '29 F · PT-20500',
      '3 visits · last 2 Sep 2026',
    ].join('\n'),
  );
  expect(s.textIn('registered-501')).toContain('No visits yet');

  // Only under "All": the other tabs are about today.
  await s.press('filter-queue');
  expect(s.exists('registry')).toBe(false);
  await s.press('filter-all');

  searchPatients.mockRejectedValueOnce(
    new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
  );
  await s.search('sharma');
  await waitForRegistry();
  expect(s.textIn('registry-note')).toBe(
    'Could not search all patients right now.',
  );
});

test('an assistant sees each of their doctors’ patients, with the doctor named', async () => {
  getMyProfile.mockResolvedValue(ASSISTANT_ME);
  const s = await renderList('assistant', { place: 'Desk 1' });
  expect(getQueue.mock.calls.map(c => c[0])).toEqual([2, 3]);
  expect(s.allText()).toContain('Today · Desk 1 · 7 patients');
  expect(s.cards()).toEqual(['11', '13', '21', '14', '15', '12', '10']);
  expect(s.textIn('patient-11')).toContain('34 M · 10:00 AM · Dr. Johnson');
  expect(s.textIn('patient-11')).toContain('With doctor');
  expect(s.textIn('patient-21')).toContain('34 M · 11:00 AM · Dr. Mehta');
  await s.press('back');
  expect(s.onBack).toHaveBeenCalled();
});

test('coming back to the screen refreshes the list', async () => {
  let focus: () => void = () => {};
  const s = await renderList('doctor', {
    onFocus: cb => {
      focus = cb;
      return () => {};
    },
  });
  expect(s.cards()).toHaveLength(6);

  // A walk-in was added meanwhile.
  const later = johnson();
  const added = {
    ...later.items[3],
    id: 30,
    token: { number: 16, label: 'A-16' },
    patient: { ...later.items[3].patient, id: 130, fullName: 'Rahul Kapoor' },
    reason: 'Cough and cold',
  };
  later.items = [...later.items, added];
  getQueue.mockResolvedValueOnce(later);
  await ReactTestRenderer.act(async () => focus());
  await flush();
  expect(s.allText()).toContain('Today · Room 103 · 7 patients');
  expect(s.textIn('patient-30')).toContain('Rahul Kapoor');
  expect(s.textIn('patient-30')).toContain('Cough and cold');
});

test('shows why loading failed, and retries', async () => {
  getQueue.mockRejectedValueOnce(
    new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
  );
  const s = await renderList('doctor');
  expect(s.textIn('patients-error')).toContain("Can't reach the server.");
  expect(s.exists('patient-search')).toBe(false);

  await s.press('patients-error-retry');
  expect(s.cards()).toHaveLength(6);
});

test('an empty day says so', async () => {
  getQueue.mockResolvedValue({ ...johnson(), items: [], line: [], late: [] });
  const s = await renderList('doctor');
  expect(s.allText()).toContain('Today · Room 103 · 0 patients');
  expect(s.textIn('patients-empty')).toBe('No patients booked for today yet.');
});

describe('opened from a stat card on the doctor’s home', () => {
  // Dr. Johnson's home: Today 6 · Waiting 1 · Seen 1 · Not arrived 3.
  const STAT = {
    all: 'total',
    waiting: 'waiting',
    seen: 'seen',
    not_arrived: 'notArrived',
  } as const;

  test.each([
    ['all', ['11', '13', '14', '15', '12', '10']],
    ['waiting', ['13']], // checked in; not A-11, who is in the room
    ['seen', ['10']],
    ['not_arrived', ['14', '15', '12']],
  ] as const)(
    '"%s" lists exactly the patients the card counted',
    async (filter, ids) => {
      const s = await renderList('doctor', { show: { filter } });
      expect(s.cards()).toEqual(ids);
      expect(s.cards()).toHaveLength(johnson().stats[STAT[filter]]);
      expect(s.byId(`filter-${filter}`).props.accessibilityState).toEqual({
        selected: true,
      });
    },
  );

  test('each tap applies again: today’s list, search cleared, on the card’s filter', async () => {
    let tap!: (filter: PatientFilter) => void;
    function FromHome() {
      const [show, setShow] = React.useState<{ filter: PatientFilter }>({
        filter: 'seen',
      });
      tap = filter => setShow({ filter });
      return (
        <PatientListScreen
          viewer="doctor"
          onBack={jest.fn()}
          onOpenPatient={jest.fn()}
          show={show}
        />
      );
    }
    const s = await mount(<FromHome />);
    await flush();
    const cards = () =>
      s.ids(/^patient-\d+$/).map(id => id.replace('patient-', ''));
    expect(cards()).toEqual(['10']);

    // The doctor moves on: another chip, a search, then "All patients".
    await s.press('filter-all');
    await s.type('patient-search', 'rohit');
    await s.press('patients-mode-all');

    // Back on Home, the same card again.
    await ReactTestRenderer.act(async () => tap('seen'));
    await flush();
    expect(cards()).toEqual(['10']);
    expect(s.byId('patient-search').props.value).toBe('');
    expect(s.byId('filter-seen').props.accessibilityState).toEqual({
      selected: true,
    });
  });
});

describe('old patient records (doctor)', () => {
  const page = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) =>
      registered(from + i, `Patient ${from + i}`, {
        visitCount: 2,
        lastVisitDate: '2026-08-12',
      }),
    );
  /** Lets "All patients"' typing pause pass. */
  const waitForSearch = async () => {
    await ReactTestRenderer.act(async () => {
      await new Promise<void>(r =>
        setTimeout(r, ALL_PATIENTS_SEARCH_DELAY_MS + 20),
      );
    });
    await flush();
  };

  test('tapping one of today’s patients opens their record', async () => {
    const onOpenPatient = jest.fn();
    const s = await renderList('doctor', { onOpenPatient });
    await s.press('patient-12');
    expect(onOpenPatient).toHaveBeenCalledWith(112);
  });

  test('a registered patient found by search opens their record', async () => {
    const onOpenPatient = jest.fn();
    searchPatients.mockResolvedValue([registered(50, 'Ritu Bansal')]);
    const s = await renderList('doctor', { onOpenPatient });
    await s.search('Ritu');
    await waitForRegistry();
    await s.press('registered-50');
    expect(onOpenPatient).toHaveBeenCalledWith(50);
  });

  test('"All patients" lists everyone at the clinic and opens a record', async () => {
    const onOpenPatient = jest.fn();
    listClinicPatients.mockResolvedValue([
      registered(50, 'Ritu Bansal', {
        visitCount: 4,
        lastVisitDate: '2026-08-12',
      }),
      registered(51, 'Amit Verma'),
    ]);
    const s = await renderList('doctor', { onOpenPatient });
    expect(listClinicPatients).not.toHaveBeenCalled(); // only when opened

    await s.press('patients-mode-all');
    await flush();
    expect(listClinicPatients).toHaveBeenCalledWith(1, '');
    expect(s.allText()).toContain('Everyone registered at the clinic');
    expect(s.textIn('registered-50')).toContain('4 visits · last 12 Aug 2026');
    expect(s.textIn('registered-51')).toContain('No visits yet');
    expect(s.exists('patient-11')).toBe(false); // today's list is hidden

    await s.press('registered-50');
    expect(onOpenPatient).toHaveBeenCalledWith(50);

    await s.press('patients-mode-today');
    expect(s.exists('patient-11')).toBe(true);
  });

  test('"All patients" search asks the server after a pause', async () => {
    listClinicPatients.mockResolvedValue([registered(50, 'Ritu Bansal')]);
    const s = await renderList('doctor', { onOpenPatient: jest.fn() });
    await s.press('patients-mode-all');
    await flush();
    listClinicPatients.mockClear();
    listClinicPatients.mockResolvedValue([]);

    await s.search('zz');
    expect(listClinicPatients).not.toHaveBeenCalled();
    await waitForSearch();
    expect(listClinicPatients).toHaveBeenCalledWith(1, 'zz');
    expect(searchPatients).not.toHaveBeenCalled(); // no second search
    expect(s.textIn('all-empty')).toBe('No patients match "zz".');
  });

  test('"All patients" loads the next page at the end of the list', async () => {
    listClinicPatients
      .mockResolvedValueOnce(page(1, 20))
      .mockResolvedValueOnce(page(21, 5));
    const s = await renderList('doctor', { onOpenPatient: jest.fn() });
    await s.press('patients-mode-all');
    await flush();
    // The list as it is now (FlatList only renders the first rows in tests).
    const list = () =>
      s.renderer.root.findAll(
        n => typeof n.props.onEndReached === 'function',
      )[0];
    expect(list().props.data).toHaveLength(20);

    await ReactTestRenderer.act(async () => {
      list().props.onEndReached();
    });
    await flush();
    expect(listClinicPatients).toHaveBeenLastCalledWith(2, '');
    expect(list().props.data).toHaveLength(25);

    // A short page was the last one.
    await ReactTestRenderer.act(async () => {
      list().props.onEndReached();
    });
    expect(listClinicPatients).toHaveBeenCalledTimes(2);
  });

  test('"All patients" failing to load says why and retries', async () => {
    listClinicPatients
      .mockRejectedValueOnce(new ApiError("Can't reach the server.", 0, 'X'))
      .mockResolvedValueOnce([registered(50, 'Ritu Bansal')]);
    const s = await renderList('doctor', { onOpenPatient: jest.fn() });
    await s.press('patients-mode-all');
    await flush();
    expect(s.allText()).toContain("Can't reach the server.");
    await s.press('all-error-retry');
    expect(s.exists('registered-50')).toBe(true);
  });

  test('the desk has no "All patients" and its cards don’t open records', async () => {
    getMyProfile.mockResolvedValue(ASSISTANT_ME);
    const s = await renderList('assistant', { place: 'Desk 1' });
    expect(s.exists('patients-mode-all')).toBe(false);
    const card = s.byId('patient-11');
    expect(card.props.onPress).toBeUndefined();
  });
});
