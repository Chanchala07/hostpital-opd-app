/**
 * @format
 */

import {
  doseLine,
  monthYear,
  visitsSummary,
  vitalsLine,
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

test('vitals on one line, only what was measured', () => {
  expect(vitalsLine(null)).toBeNull();
  expect(
    vitalsLine({
      temperatureF: 101.2,
      bp: '118/78',
      pulse: 96,
      spo2: 97,
      weightKg: 72,
      heightCm: null,
      hasFever: true,
      recordedAt: null,
    }),
  ).toBe('Temp 101.2 °F · BP 118/78 · Pulse 96 · SpO₂ 97% · 72 kg');
  expect(
    vitalsLine({
      temperatureF: null,
      bp: null,
      pulse: 80,
      spo2: null,
      weightKg: null,
      heightCm: null,
      hasFever: false,
      recordedAt: null,
    }),
  ).toBe('Pulse 80');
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
