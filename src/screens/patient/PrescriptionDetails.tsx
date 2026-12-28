import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Pill } from 'lucide-react-native';
import type { MyPrescriptionDetail } from '../../api/myPrescriptions';
import type { PrescriptionItem } from '../../api/visits';
import Avatar from '../../components/Avatar';
import { colors } from '../../theme/colors';
import { dateParts, formatShortDate } from '../../utils/format';
import { doseLabel, parseFrequency } from '../doctor/prescriptionForm';
import { dateOf, isOngoing, lastDoseDay } from './myPrescriptionHelpers';
import PrescriptionPhotos from './PrescriptionPhotos';

const DOSE_TIMES = ['Morning', 'Afternoon', 'Night'];

const TINTS = [
  { bg: colors.primarySoft, fg: colors.primary },
  { bg: colors.purpleSoft, fg: colors.purple },
  { bg: colors.successSoft, fg: colors.success },
];

export const daysText = (n: number) => (n === 1 ? '1 day' : `${n} days`);

/**
 * One prescription: the doctor and visit, the photos of the paper
 * prescription (the doctor's and mine; I can add some), every medicine with
 * its doses, advice and tests, and the follow-up while it's still ahead. A list of
 * cards, laid out by the parent (the Prescription screen, a past visit).
 */
export default function PrescriptionDetails({
  rx,
  onBook,
}: {
  rx: MyPrescriptionDetail;
  onBook: () => void;
}) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const lastDay = lastDoseDay(rx);
  const ongoing = isOngoing(rx, now);
  const followUp = rx.followUpDate ? dateOf(rx.followUpDate) : null;
  const temp = rx.vitals?.temperatureF;

  return (
    <>
      {/* Doctor + visit */}
      <View testID="rx-visit" style={styles.card}>
        <View style={styles.doctorRow}>
          <Avatar
            name={rx.doctor.fullName}
            size={48}
            photo={rx.doctor.photoPath}
          />
          <View style={styles.flex}>
            <Text style={styles.doctorName}>{rx.doctor.fullName}</Text>
            <Text style={styles.mutedSmall}>
              {[rx.doctor.departmentName, rx.doctor.qualification]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <Text style={styles.mutedSmall}>
              {[rx.facility.name, rx.token ? `Token ${rx.token}` : null]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        </View>
        <View style={styles.vitalsRow}>
          <Vital label="Diagnosis" value={rx.diagnosis ?? '—'} />
          <Vital
            label="Temp"
            value={temp != null ? `${temp}°F` : '—'}
            alert={rx.vitals?.hasFever}
          />
          <Vital label="BP" value={rx.vitals?.bp ?? '—'} />
        </View>
        {rx.complaint ? (
          <Text style={styles.visitFor}>
            <Text style={styles.visitForLabel}>Visit for </Text>
            {rx.complaint}
          </Text>
        ) : null}
        <Text style={styles.visitFor}>
          <Text style={styles.visitForLabel}>Patient </Text>
          {`${rx.patient.fullName} · ${rx.patient.patientCode}`}
        </Text>
      </View>

      {/* Photos of the paper prescription */}
      {rx.visitId != null ? (
        <PrescriptionPhotos visitId={rx.visitId} initialPhotos={rx.photos} />
      ) : null}

      {/* Medicines */}
      <View style={styles.rowBetween}>
        <Text style={styles.sectionTitle}>
          {`Medicines (${rx.medicines.length})`}
        </Text>
        {lastDay ? (
          <View
            testID="course-status"
            style={[styles.course, ongoing && styles.courseOngoing]}
          >
            <Text
              style={[styles.courseText, ongoing && styles.courseTextOngoing]}
            >
              {ongoing
                ? `Ongoing · till ${formatShortDate(lastDay)}`
                : `Course ended ${formatShortDate(lastDay)}`}
            </Text>
          </View>
        ) : null}
      </View>
      {rx.medicines.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.mutedSmall}>
            No medicines were prescribed at this visit.
          </Text>
        </View>
      ) : (
        rx.medicines.map((m, i) => (
          <MedicineCard key={m.id} medicine={m} index={i} />
        ))
      )}

      {/* Advice + tests */}
      {rx.advice || rx.testsAdvised.length > 0 ? (
        <View testID="rx-advice" style={styles.card}>
          <Text style={[styles.cardTitle, styles.cardHeader]}>
            {"Doctor's advice"}
          </Text>
          {rx.advice ? (
            <Text style={styles.adviceText}>{rx.advice}</Text>
          ) : null}
          {rx.testsAdvised.length > 0 ? (
            <>
              <Text style={styles.testsTitle}>Tests advised</Text>
              {rx.testsAdvised.map(test => (
                <View key={test} style={styles.bulletRow}>
                  <Text style={styles.bullet}>•</Text>
                  <Text style={styles.adviceText}>{test}</Text>
                </View>
              ))}
            </>
          ) : null}
        </View>
      ) : null}

      {/* Follow-up, while it is still ahead */}
      {followUp && followUp.getTime() >= today.getTime() ? (
        <FollowUpCard
          date={followUp}
          note={`Book your visit with ${rx.doctor.fullName}`}
          onBook={onBook}
        />
      ) : null}
    </>
  );
}

function Vital({
  label,
  value,
  alert = false,
}: {
  label: string;
  value: string;
  alert?: boolean;
}) {
  return (
    <View style={styles.vital}>
      <Text style={styles.vitalLabel}>{label}</Text>
      <Text
        style={[styles.vitalValue, alert && styles.alert]}
        numberOfLines={2}
      >
        {value}
      </Text>
    </View>
  );
}

function MedicineCard({
  medicine: m,
  index,
}: {
  medicine: PrescriptionItem;
  index: number;
}) {
  const tint = TINTS[index % TINTS.length];
  const doses = parseFrequency(m.frequency);
  const detail = [m.form, m.instructions].filter(Boolean).join(' · ');
  return (
    <View testID={`medicine-${index}`} style={styles.card}>
      <View style={styles.medicineHeader}>
        <View style={[styles.medicineIcon, { backgroundColor: tint.bg }]}>
          <Pill size={20} color={tint.fg} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.medicineName}>{m.displayName}</Text>
          {detail ? <Text style={styles.mutedSmall}>{detail}</Text> : null}
        </View>
        <View style={styles.medicineDuration}>
          <Text style={styles.medicineDays}>{daysText(m.durationDays)}</Text>
          {m.timing ? <Text style={styles.mutedTiny}>{m.timing}</Text> : null}
        </View>
      </View>
      <View style={styles.doseTiles}>
        {DOSE_TIMES.map((label, i) => {
          const active = doses[i] > 0;
          return (
            <View
              key={label}
              style={[styles.doseTile, active && styles.doseTileActive]}
            >
              <Text
                style={[
                  styles.doseTileLabel,
                  active && styles.doseTileTextActive,
                ]}
              >
                {label}
              </Text>
              <Text
                style={[
                  styles.doseTileValue,
                  active && styles.doseTileTextActive,
                ]}
              >
                {active ? doseLabel(doses[i]) : '—'}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function FollowUpCard({
  date,
  note,
  onBook,
}: {
  date: Date;
  note: string;
  onBook: () => void;
}) {
  const { weekday, day, month } = dateParts(date);
  return (
    <View testID="follow-up" style={styles.followUpCard}>
      <View style={styles.followUpDate}>
        <Text style={styles.followUpSmall}>{weekday.toUpperCase()}</Text>
        <Text style={styles.followUpDay}>{day}</Text>
        <Text style={styles.followUpSmall}>{month.toUpperCase()}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.followUpTitle}>Follow-up visit</Text>
        <Text style={styles.followUpNote}>{note}</Text>
      </View>
      <Pressable
        testID="book-follow-up"
        onPress={onBook}
        style={({ pressed }) => [
          styles.followUpButton,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel="Book follow-up visit"
      >
        <Text style={styles.followUpButtonText}>Book</Text>
      </Pressable>
    </View>
  );
}

const RADIUS = 16;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  pressed: { opacity: 0.8 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: RADIUS,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  cardHeader: { marginBottom: 8 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: colors.navy },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.navy },
  mutedSmall: { fontSize: 13, color: colors.muted },
  mutedTiny: { fontSize: 12, color: colors.muted },
  alert: { color: colors.alertLabel },

  // Doctor + visit
  doctorRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  doctorName: { fontSize: 17, fontWeight: '700', color: colors.text },
  vitalsRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  vital: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: colors.background,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  vitalLabel: { fontSize: 12, color: colors.muted },
  vitalValue: {
    marginTop: 2,
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  visitFor: { marginTop: 10, fontSize: 14, color: colors.text },
  visitForLabel: { color: colors.muted },

  // Course
  course: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.neutralSoft,
  },
  courseOngoing: { backgroundColor: colors.successSoft },
  courseText: { fontSize: 12, fontWeight: '700', color: colors.neutralText },
  courseTextOngoing: { color: colors.successText },

  // Medicine
  medicineHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  medicineIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medicineName: { fontSize: 16, fontWeight: '700', color: colors.text },
  medicineDuration: { alignItems: 'flex-end' },
  medicineDays: { fontSize: 15, fontWeight: '700', color: colors.text },
  doseTiles: { flexDirection: 'row', gap: 8, marginTop: 14 },
  doseTile: {
    flex: 1,
    borderRadius: 10,
    backgroundColor: colors.background,
    paddingVertical: 8,
    alignItems: 'center',
  },
  doseTileActive: { backgroundColor: colors.primarySoft },
  doseTileLabel: { fontSize: 12, color: colors.placeholder },
  doseTileValue: {
    marginTop: 2,
    fontSize: 16,
    fontWeight: '700',
    color: colors.placeholder,
  },
  doseTileTextActive: { color: colors.primary },

  // Advice
  adviceText: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.text },
  testsTitle: {
    marginTop: 12,
    marginBottom: 6,
    fontSize: 14,
    fontWeight: '700',
    color: colors.navy,
  },
  bulletRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  bullet: { fontSize: 15, color: colors.text },

  // Follow-up
  followUpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: RADIUS,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    backgroundColor: colors.noteSoft,
    padding: 16,
  },
  followUpDate: {
    width: 56,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  followUpSmall: { fontSize: 11, fontWeight: '700', color: colors.warningText },
  followUpDay: { fontSize: 22, fontWeight: '800', color: colors.noteText },
  followUpTitle: { fontSize: 16, fontWeight: '700', color: colors.noteText },
  followUpNote: { marginTop: 2, fontSize: 13, color: colors.noteText },
  followUpButton: {
    borderRadius: 10,
    backgroundColor: colors.warningText,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  followUpButtonText: { fontSize: 14, fontWeight: '700', color: colors.white },
});
