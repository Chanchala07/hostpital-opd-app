// Text for the doctor's patient record. Kept apart so it's easy to test.

import type { PatientProfile, Vitals } from '../../api/patientHistory';
import type { PrescriptionItem } from '../../api/visits';
import { MONTHS } from '../../utils/format';
import { formatIsoDate } from '../common/patientListModel';

/** "2025-03-04" → "Mar 2025" */
export function monthYear(iso: string): string {
  const [y, m] = iso.slice(0, 10).split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** "6 visits · since Mar 2025 · last 12 Aug 2026", or "No visits yet". */
export function visitsSummary(
  p: Pick<PatientProfile, 'visitCount' | 'firstVisitDate' | 'lastVisitDate'>,
): string {
  if (p.visitCount <= 0) {
    return 'No visits yet';
  }
  return [
    `${p.visitCount} ${p.visitCount === 1 ? 'visit' : 'visits'}`,
    p.firstVisitDate && p.visitCount > 1
      ? `since ${monthYear(p.firstVisitDate)}`
      : null,
    p.lastVisitDate ? `last ${formatIsoDate(p.lastVisitDate)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export type VitalItem = {
  key: string;
  label: string;
  value: string;
  /** Fever. */
  alert: boolean;
};

/** Only what was measured, as label/value tiles. */
export function vitalItems(v: Vitals | null | undefined): VitalItem[] {
  if (!v) {
    return [];
  }
  const items: (VitalItem | null)[] = [
    v.temperatureF != null
      ? {
          key: 'temp',
          label: 'Temp',
          value: `${v.temperatureF} °F`,
          alert: v.hasFever,
        }
      : null,
    v.bp ? { key: 'bp', label: 'BP', value: v.bp, alert: false } : null,
    v.pulse != null
      ? { key: 'pulse', label: 'Pulse', value: `${v.pulse}`, alert: false }
      : null,
    v.spo2 != null
      ? { key: 'spo2', label: 'SpO₂', value: `${v.spo2}%`, alert: false }
      : null,
    v.weightKg != null
      ? {
          key: 'weight',
          label: 'Weight',
          value: `${v.weightKg} kg`,
          alert: false,
        }
      : null,
    v.heightCm != null
      ? {
          key: 'height',
          label: 'Height',
          value: `${v.heightCm} cm`,
          alert: false,
        }
      : null,
  ];
  return items.filter((i): i is VitalItem => i !== null);
}

/** The reason the server fills in for a desk booking; not a complaint. */
const DESK_BOOKING_REASON = 'booked at the desk';

/** What the patient came with, or null when nothing real was noted. */
export function realComplaint(c: string | null | undefined): string | null {
  const text = c?.trim();
  if (!text || text.toLowerCase() === DESK_BOOKING_REASON) {
    return null;
  }
  return text;
}

/** "2026-08-12" → { day: '12', month: 'Aug', year: '2026' } */
export function dateBlock(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return { day: String(d), month: MONTHS[m - 1], year: String(y) };
}

/** "1 medicine", "3 medicines" */
export const medicinesCount = (n: number) =>
  `${n} ${n === 1 ? 'medicine' : 'medicines'}`;

/** "1 report", "2 reports" */
export const reportsCount = (n: number) =>
  `${n} ${n === 1 ? 'report' : 'reports'}`;

/** "1-0-1 · 5 days · After food · Avoid driving" */
export function doseLine(m: PrescriptionItem): string {
  return [
    m.frequency,
    `${m.durationDays} ${m.durationDays === 1 ? 'day' : 'days'}`,
    m.timing,
    m.instructions,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "₹500 · Paid" */
export function feeLabel(fee: {
  amount: number | string;
  paymentStatus: string;
}) {
  const status = fee.paymentStatus.replace(/_/g, ' ');
  return `₹${Number(fee.amount)} · ${status[0].toUpperCase()}${status.slice(
    1,
  )}`;
}
