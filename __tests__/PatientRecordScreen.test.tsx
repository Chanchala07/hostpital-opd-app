/**
 * @format
 */

import React from 'react';
import { Linking } from 'react-native';
import { ApiError } from '../src/api/client';
import * as historyApi from '../src/api/patientHistory';
import type {
  LabReport,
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
  const s = await mount(
    <PatientRecordScreen
      navigation={{ goBack } as never}
      route={
        {
          key: 'PatientRecord',
          name: 'PatientRecord',
          params: { patientId: 41 },
        } as never
      }
    />,
  );
  return { ...s, goBack };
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

test('summary: who they are, visits, allergies, conditions, vitals', async () => {
  const s = await renderRecord();
  const text = s.allText();
  expect(text).toContain('Rohit Kulkarni');
  expect(text).toContain('34 M · PT-20418');
  const summary = s.textIn('record-summary');
  expect(summary).toContain('9876543210');
  expect(summary).toContain('Blood O+');
  expect(summary).toContain('4 visits · since Mar 2025 · last 12 Aug 2026');
  expect(summary).toContain('Allergy: Penicillin');
  expect(summary).toContain('Asthma');
  expect(summary).toContain('Salbutamol inhaler');
  expect(summary).toContain('Temp 98.6 °F · BP 120/80 · Pulse 78');
});

test('past prescriptions come first, with medicines and advice', async () => {
  const s = await renderRecord();
  expect(s.allText()).toContain('Prescriptions (1)');
  expect(s.allText()).toContain('Visits (2)');
  expect(s.allText()).toContain('Reports (1)');
  const rx = s.textIn('rx-31');
  expect(rx).toContain('12 Aug 2026');
  expect(rx).toContain('RX-3381');
  expect(rx).toContain('Dr. Sarah Johnson · General Medicine');
  expect(rx).toContain('Fever, sore throat');
  expect(rx).toContain('Viral fever');
  expect(rx).toContain('Paracetamol 650 mg');
  expect(rx).toContain('1-0-1 · 5 days · After food');
  expect(rx).toContain('Fluids, rest 3 days');
  expect(rx).toContain('CBC');
  expect(rx).toContain('Temp 101.2 °F');
});

test('visits: today’s open visit and past diagnoses', async () => {
  const s = await renderRecord();
  await s.press('record-tab-visits');
  expect(s.textIn('visit-77')).toContain('In consultation');
  expect(s.textIn('visit-70')).toMatch(/12 Aug 2026[\s\S]*Viral fever/);
  expect(s.exists('rx-31')).toBe(false);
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
  await s.press('open-report-5');
  expect(openURL).toHaveBeenCalledWith('https://files.example.com/cbc.pdf');
});

test('a new patient: empty tabs say so', async () => {
  api.getPatientProfile.mockResolvedValue({
    ...PROFILE,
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
  expect(s.textIn('record-summary')).toContain('No visits yet');
  expect(s.textIn('record-summary')).toContain('No known allergies');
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
