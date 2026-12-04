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

/** "Temp 101.2 °F · BP 118/78 · Pulse 96 · SpO₂ 97% · 72 kg", or null. */
export function vitalsLine(v: Vitals | null | undefined): string | null {
  if (!v) {
    return null;
  }
  const parts = [
    v.temperatureF != null ? `Temp ${v.temperatureF} °F` : null,
    v.bp ? `BP ${v.bp}` : null,
    v.pulse != null ? `Pulse ${v.pulse}` : null,
    v.spo2 != null ? `SpO₂ ${v.spo2}%` : null,
    v.weightKg != null ? `${v.weightKg} kg` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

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
