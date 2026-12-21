/**
 * @format
 */

import {
  dateBlock,
  doseLine,
  medicinesCount,
  monthYear,
  realComplaint,
  reportsCount,
  visitsSummary,
  vitalItems,
} from '../src/screens/doctor/patientRecordHelpers';

test('month and year of a date', () => {
  expect(monthYear('2025-03-04')).toBe('Mar 2025');
});

test.each([
  [
    { visitCount: 0, firstVisitDate: null, lastVisitDate: null },
    'No visits yet',
  ],
  [
    {
      visitCount: 1,
      firstVisitDate: '2026-08-12',
      lastVisitDate: '2026-08-12',
    },
    '1 visit · last 12 Aug 2026',
  ],
  [
    {
      visitCount: 4,
      firstVisitDate: '2025-03-04',
      lastVisitDate: '2026-08-12',
    },
    '4 visits · since Mar 2025 · last 12 Aug 2026',
  ],
])('visits summary %#', (p, text) => {
  expect(visitsSummary(p)).toBe(text);
});

test('vitals as tiles, only what was measured; fever stands out', () => {
  expect(vitalItems(null)).toEqual([]);
  expect(
    vitalItems({
      temperatureF: 101.2,
      bp: '118/78',
      pulse: 96,
      spo2: 97,
      weightKg: 72,
      heightCm: 172,
      hasFever: true,
      recordedAt: null,
    }),
  ).toEqual([
    { key: 'temp', label: 'Temp', value: '101.2 °F', alert: true },
    { key: 'bp', label: 'BP', value: '118/78', alert: false },
    { key: 'pulse', label: 'Pulse', value: '96', alert: false },
    { key: 'spo2', label: 'SpO₂', value: '97%', alert: false },
    { key: 'weight', label: 'Weight', value: '72 kg', alert: false },
    { key: 'height', label: 'Height', value: '172 cm', alert: false },
  ]);
  expect(
    vitalItems({
      temperatureF: null,
      bp: null,
      pulse: 80,
      spo2: null,
      weightKg: null,
      heightCm: null,
      hasFever: false,
      recordedAt: null,
    }),
  ).toEqual([{ key: 'pulse', label: 'Pulse', value: '80', alert: false }]);
});

test('a desk booking’s placeholder reason is not a complaint', () => {
  expect(realComplaint('Fever, sore throat')).toBe('Fever, sore throat');
  expect(realComplaint('  Cough ')).toBe('Cough');
  expect(realComplaint('Booked at the desk')).toBeNull();
  expect(realComplaint('booked at the desk')).toBeNull();
  expect(realComplaint('   ')).toBeNull();
  expect(realComplaint(null)).toBeNull();
});

test('date block and counts', () => {
  expect(dateBlock('2026-08-02')).toEqual({
    day: '2',
    month: 'Aug',
    year: '2026',
  });
  expect(medicinesCount(1)).toBe('1 medicine');
  expect(medicinesCount(3)).toBe('3 medicines');
  expect(reportsCount(1)).toBe('1 report');
  expect(reportsCount(2)).toBe('2 reports');
});

test('how to take a medicine', () => {
  const m = {
    id: 1,
    medicineName: 'Paracetamol',
    displayName: 'Paracetamol 650 mg',
    form: 'Tablet',
    strength: '650 mg',
    frequency: '1-0-1',
    durationDays: 5,
    timing: 'After food',
    instructions: null,
  };
  expect(doseLine(m)).toBe('1-0-1 · 5 days · After food');
  expect(
    doseLine({ ...m, durationDays: 1, timing: null, instructions: 'If fever' }),
  ).toBe('1-0-1 · 1 day · If fever');
});
