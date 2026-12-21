/**
 * @format
 */

import React from 'react';
import { Linking } from 'react-native';
import { ApiError } from '../src/api/client';
import * as historyApi from '../src/api/patientHistory';
import type {
  LabReport,
  PastPrescription,
  PastVisit,
  PatientProfile,
  PrescriptionHistory,
} from '../src/api/patientHistory';
import PatientRecordScreen from '../src/screens/doctor/PatientRecordScreen';
import { mount, unmountAll } from '../test-utils/render';

jest.mock('../src/api/patientHistory', () => ({
  getPatientProfile: jest.fn(),
  getPrescriptionHistory: jest.fn(),
  getVisitHistory: jest.fn(),
  getLabReports: jest.fn(),
}));

const api = historyApi as unknown as Record<string, jest.Mock>;

const PROFILE: PatientProfile = {
  id: 41,
  patientCode: 'PT-20418',
  fullName: 'Rohit Kulkarni',
  age: 34,
  gender: 'male',
  ageGender: '34 M',
  phone: '9876543210',
  dateOfBirth: '1992-05-10',
  bloodGroup: 'O+',
  allergies: ['Penicillin'],
  conditions: ['Asthma'],
  currentMedicines: ['Salbutamol inhaler'],
  address: null,
  surgicalFamilyHistory: null,
  visitCount: 4,
  firstVisitDate: '2025-03-04',
  lastVisitDate: '2026-08-12',
  latestVitals: {
    temperatureF: 98.6,
    bp: '120/80',
    pulse: 78,
    spo2: 98,
    weightKg: 72,
    heightCm: 172,
    hasFever: false,
    recordedAt: null,
  },
};

const RX: PrescriptionHistory = {
  totalVisits: 1,
  items: [
    {
      prescriptionId: 31,
      rxCode: 'RX-3381',
      visitId: 70,
      date: '2026-08-12',
      doctor: {
        id: 2,
        fullName: 'Dr. Sarah Johnson',
        departmentName: 'General Medicine',
      },
      complaint: 'Fever, sore throat',
      diagnosis: 'Viral fever',
      outcome: 'Recovered in 5 days',
      advice: 'Fluids, rest 3 days',
      testsAdvised: ['CBC'],
      vitals: {
        temperatureF: 101.2,
        bp: '118/78',
        pulse: 96,
        spo2: null,
        weightKg: 72,
        heightCm: null,
        hasFever: true,
        recordedAt: null,
      },
      medicines: [
        {
          id: 88,
          medicineName: 'Paracetamol',
          form: 'Tablet',
          strength: '650 mg',
          displayName: 'Paracetamol 650 mg',
          frequency: '1-0-1',
          durationDays: 5,
          timing: 'After food',
          instructions: null,
        },
      ],
      medicineCount: 1,
    },
  ],
};

const VISITS: PastVisit[] = [
  {
    visitId: 77,
    date: '2026-11-18',
    status: 'in_progress',
    diagnosis: null,
    label: 'In consultation',
    complaint: 'Headache',
    doctorName: 'Dr. Sarah Johnson',
    vitals: null,
    hasFever: false,
  },
  {
    visitId: 70,
    date: '2026-08-12',
    status: 'completed',
    diagnosis: 'Viral fever',
    label: 'Viral fever',
    complaint: 'Fever, sore throat',
    doctorName: 'Dr. Sarah Johnson',
    vitals: null,
    hasFever: true,
  },
];

const REPORTS: LabReport[] = [
  {
    id: 5,
    visitId: 70,
    name: 'Complete blood count',
    reportDate: '2026-08-13',
    resultSummary: 'WBC 12,400',
    resultFlag: 'high',
    fileUrl: 'https://files.example.com/cbc.pdf',
  },
];

beforeEach(() => {
  api.getPatientProfile.mockReset().mockResolvedValue(PROFILE);
  api.getPrescriptionHistory.mockReset().mockResolvedValue(RX);
  api.getVisitHistory.mockReset().mockResolvedValue(VISITS);
  api.getLabReports.mockReset().mockResolvedValue(REPORTS);
});

afterEach(async () => {
  await unmountAll();
  jest.restoreAllMocks();
});

async function renderRecord() {
  const goBack = jest.fn();
  const navigate = jest.fn();
  const s = await mount(
    <PatientRecordScreen
      navigation={{ goBack, navigate } as never}
      route={
        {
          key: 'PatientRecord',
          name: 'PatientRecord',
          params: { patientId: 41 },
        } as never
      }
    />,
  );
  return { ...s, goBack, navigate };
}

test('loads the whole record of that patient', async () => {
  await renderRecord();
  for (const fn of [
    api.getPatientProfile,
    api.getPrescriptionHistory,
    api.getVisitHistory,
    api.getLabReports,
  ]) {
    expect(fn).toHaveBeenCalledWith(41);
  }
});

/** Older, from a desk booking: no diagnosis, no medicines. */
const OLDER_RX: PastPrescription = {
  prescriptionId: 25,
  rxCode: 'RX-2001',
  visitId: 60,
  date: '2026-05-02',
  doctor: { id: 2, fullName: 'Dr. Sarah Johnson', departmentName: null },
  complaint: 'Booked at the desk',
  diagnosis: null,
  outcome: null,
  advice: null,
  testsAdvised: [],
  vitals: null,
  medicines: [],
  medicineCount: 0,
};

const OLDER_VISIT: PastVisit = {
  visitId: 60,
  date: '2026-05-02',
  status: 'completed',
  diagnosis: null,
  label: 'Booked at the desk',
  complaint: 'Booked at the desk',
  doctorName: 'Dr. Sarah Johnson',
  vitals: null,
  hasFever: false,
};

function withOlderVisit() {
  api.getPrescriptionHistory.mockResolvedValue({
    totalVisits: 2,
    items: [...RX.items, OLDER_RX],
  });
  api.getVisitHistory.mockResolvedValue([...VISITS, OLDER_VISIT]);
}

test('summary: visits, last visit and blood group at a glance', async () => {
  const s = await renderRecord();
  expect(s.allText()).toContain('Rohit Kulkarni');
  expect(s.allText()).toContain('34 M · PT-20418');
  expect(s.textIn('stat-visits')).toBe('Visits\n4\nsince Mar 2025');
  expect(s.textIn('stat-last-visit')).toBe('Last visit\n12 Aug\n2026');
  expect(s.textIn('stat-blood')).toBe('Blood group\nO+');
  expect(s.textIn('record-summary')).toContain('9876543210');
});

test('the doctor can call the patient', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const s = await renderRecord();
  await s.press('call-patient');
  expect(openURL).toHaveBeenCalledWith('tel:9876543210');
});

test('allergies, conditions and current medicines, each labelled', async () => {
  const s = await renderRecord();
  const health = s.textIn('record-health');
  expect(health).toContain('Allergies\nPenicillin');
  expect(health).toContain('Conditions\nAsthma');
  expect(health).toContain('Current medicines\nSalbutamol inhaler');
});

test('latest vitals as tiles; a fever stands out', async () => {
  const s = await renderRecord();
  const vitals = s.textIn('record-vitals');
  expect(vitals).toContain('Latest vitals');
  for (const tile of [
    'Temp\n98.6 °F',
    'BP\n120/80',
    'Pulse\n78',
    'SpO₂\n98%',
    'Weight\n72 kg',
    'Height\n172 cm',
  ]) {
    expect(vitals).toContain(tile);
  }
  expect(vitals).not.toContain('Fever');

  api.getPatientProfile.mockResolvedValue({
    ...PROFILE,
    latestVitals: {
      ...PROFILE.latestVitals!,
      temperatureF: 101.2,
      hasFever: true,
    },
  });
  const fever = await renderRecord();
  expect(fever.textIn('record-vitals')).toContain('Temp · Fever\n101.2 °F');
});

test('tabs show how many of each there are', async () => {
  const s = await renderRecord();
  expect(s.textIn('record-tab-prescriptions')).toBe('Prescriptions\n1');
  expect(s.textIn('record-tab-visits')).toBe('Visits\n2');
  expect(s.textIn('record-tab-reports')).toBe('Reports\n1');
});

test('the newest prescription comes first and open, all of it', async () => {
  const s = await renderRecord();
  const rx = s.textIn('rx-31');
  expect(rx).toContain('12\nAUG\n2026');
  expect(rx).toContain('Viral fever');
  expect(rx).toContain('Dr. Sarah Johnson · General Medicine');
  expect(rx).toContain('RX-3381 · 1 medicine');
  expect(rx).toContain('Complaint\nFever, sore throat');
  expect(rx).toContain('Medicines (1)');
  expect(rx).toContain('Paracetamol 650 mg\nTablet · 5 days · After food');
  expect(s.textIn('medicine-88')).toContain(
    'Morning\n1\nAfternoon\n—\nNight\n1',
  );
  expect(rx).toContain('Advice\nFluids, rest 3 days');
  expect(rx).toContain('Tests advised\nCBC');
  expect(rx).toContain('Vitals at this visit\nTemp 101.2 °F\nBP 118/78');
  expect(rx).toContain('Outcome\nRecovered in 5 days');
});

test('older prescriptions start closed and open on tap', async () => {
  withOlderVisit();
  const s = await renderRecord();
  expect(s.ids(/^rx-\d+$/)).toEqual(['rx-31', 'rx-25']);
  const closed = s.textIn('rx-25');
  expect(closed).toContain('No diagnosis recorded');
  expect(closed).toContain('RX-2001 · 0 medicines');
  expect(closed).not.toContain('Medicines (0)');

  await s.press('rx-25-toggle');
  const open = s.textIn('rx-25');
  expect(open).toContain('No medicines were prescribed.');
  // The desk booking's placeholder is not shown as a complaint.
  expect(open).not.toContain('Booked at the desk');
  expect(open).not.toContain('Complaint');

  await s.press('rx-31-toggle');
  expect(s.textIn('rx-31')).not.toContain('Paracetamol');
  expect(s.textIn('rx-31')).toContain('Viral fever');
});

test('visits: a timeline, today’s open visit on top', async () => {
  const s = await renderRecord();
  await s.press('record-tab-visits');
  expect(s.ids(/^visit-\d+$/)).toEqual(['visit-77', 'visit-70']);
  expect(s.textIn('visit-77')).toContain('In consultation');
  expect(s.textIn('visit-77')).toContain('Headache');
  expect(s.textIn('visit-77')).not.toContain('No diagnosis recorded');
  expect(s.textIn('visit-70')).toMatch(/12 Aug 2026[\s\S]*Viral fever/);
  expect(s.textIn('visit-70')).toContain('Dr. Sarah Johnson');
  expect(s.exists('rx-31')).toBe(false);
  // Its prescription and report are one tap away; today's has none yet.
  expect(s.textIn('visit-70-rx')).toBe('Prescription RX-3381');
  expect(s.textIn('visit-70-reports')).toBe('1 report');
  expect(s.exists('visit-77-rx')).toBe(false);
  expect(s.exists('visit-77-reports')).toBe(false);
});

test('tapping a visit opens that whole day on its own screen', async () => {
  const s = await renderRecord();
  await s.press('record-tab-visits');
  expect(s.byId('open-visit-70').props.accessibilityLabel).toBe(
    'Visit on 12 Aug 2026',
  );
  await s.press('open-visit-70');
  expect(s.navigate).toHaveBeenCalledWith('VisitDetail', {
    patientId: 41,
    visitId: 70,
    patientName: 'Rohit Kulkarni',
  });
  // today's open visit too
  await s.press('open-visit-77');
  expect(s.navigate).toHaveBeenLastCalledWith(
    'VisitDetail',
    expect.objectContaining({ visitId: 77 }),
  );
});

test('a visit opens its prescription, even an older closed one', async () => {
  withOlderVisit();
  const s = await renderRecord();
  await s.press('record-tab-visits');
  expect(s.textIn('visit-60')).toContain('No diagnosis recorded');
  expect(s.textIn('visit-60')).not.toContain('Booked at the desk');
  await s.press('visit-60-rx');
  expect(s.exists('visit-60')).toBe(false);
  expect(s.textIn('rx-25')).toContain('No medicines were prescribed.');
});

test('a visit opens its reports', async () => {
  const s = await renderRecord();
  await s.press('record-tab-visits');
  await s.press('visit-70-reports');
  expect(s.exists('visit-70')).toBe(false);
  expect(s.textIn('report-5')).toContain('Complete blood count');
});

test('reports: result, flag, and the file opens', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const s = await renderRecord();
  await s.press('record-tab-reports');
  const report = s.textIn('report-5');
  expect(report).toContain('Complete blood count');
  expect(report).toContain('High');
  expect(report).toContain('13 Aug 2026');
  expect(report).toContain('WBC 12,400');
  expect(report).toContain('Open report');
  await s.press('open-report-5');
  expect(openURL).toHaveBeenCalledWith('https://files.example.com/cbc.pdf');
});

test('a new patient: empty tabs say so', async () => {
  api.getPatientProfile.mockResolvedValue({
    ...PROFILE,
    phone: null,
    bloodGroup: null,
    allergies: [],
    conditions: [],
    currentMedicines: [],
    visitCount: 0,
    firstVisitDate: null,
    lastVisitDate: null,
    latestVitals: null,
  });
  api.getPrescriptionHistory.mockResolvedValue({ totalVisits: 0, items: [] });
  api.getVisitHistory.mockResolvedValue([]);
  api.getLabReports.mockResolvedValue([]);
  const s = await renderRecord();
  expect(s.textIn('stat-visits')).toBe('Visits\n0\nnone yet');
  expect(s.textIn('stat-last-visit')).toBe('Last visit\n—');
  expect(s.textIn('stat-blood')).toBe('Blood group\n—\nnot recorded');
  expect(s.exists('call-patient')).toBe(false);
  expect(s.textIn('record-health')).toBe('Allergies\nNo known allergies');
  expect(s.exists('record-vitals')).toBe(false);
  expect(s.textIn('record-tab-prescriptions')).toBe('Prescriptions\n0');
  expect(s.textIn('section-empty')).toBe(
    'No prescriptions at this clinic yet.',
  );
  await s.press('record-tab-visits');
  expect(s.textIn('section-empty')).toBe('No visits yet.');
  await s.press('record-tab-reports');
  expect(s.textIn('section-empty')).toBe('No lab reports yet.');
});

test('the record failing to load says why and retries', async () => {
  api.getPatientProfile.mockRejectedValueOnce(
    new ApiError('Patient not found', 404, 'NOT_FOUND'),
  );
  const s = await renderRecord();
  expect(s.allText()).toContain('Patient not found');
  expect(s.exists('record-summary')).toBe(false);
  await s.press('record-error-retry');
  expect(s.exists('record-summary')).toBe(true);
});

test('one tab failing keeps the rest, and can be retried', async () => {
  api.getVisitHistory.mockRejectedValueOnce(
    new ApiError("Can't reach the server.", 0, 'NETWORK_ERROR'),
  );
  const s = await renderRecord();
  expect(s.exists('rx-31')).toBe(true);
  await s.press('record-tab-visits');
  expect(s.textIn('section-error')).toContain("Can't reach the server.");
  await s.press('section-retry');
  expect(s.exists('visit-70')).toBe(true);
});

test('back', async () => {
  const s = await renderRecord();
  await s.press('back');
  expect(s.goBack).toHaveBeenCalled();
});
