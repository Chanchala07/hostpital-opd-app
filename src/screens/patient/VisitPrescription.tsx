import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { FileText } from 'lucide-react-native';
import type { MyAppointment } from '../../api/myAppointments';
import {
  findPrescriptionOf,
  type MyPrescriptionDetail,
} from '../../api/myPrescriptions';
import Avatar from '../../components/Avatar';
import { colors } from '../../theme/colors';
import { userMessage } from '../../utils/errors';
import { formatSlotTime } from '../../utils/format';
import PrescriptionDetails from './PrescriptionDetails';
import PrescriptionPhotos from './PrescriptionPhotos';

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; rx: MyPrescriptionDetail | null };

/**
 * A past appointment: the prescription written at that visit, in place of
 * the token card. Only a completed visit can have one (the doctor finalises
 * it on "Complete visit", when it has medicines). Without one: the doctor,
 * the clinic and the booking, and why there's no prescription; once the
 * visit happened, its photos too, so a paper prescription can be added.
 */
export default function VisitPrescription({
  appointment: a,
  reloadKey,
  onBook,
}: {
  appointment: MyAppointment;
  /** Bumped by the screen's refresh: look again, keeping what's shown. */
  reloadKey: number;
  /** "Book" on the follow-up card. */
  onBook: () => void;
}) {
  const lookUp = a.status === 'completed';
  const patientId = a.patient.id;
  const doctorId = a.doctor.id;
  const facilityId = a.facility.id;
  const date = a.opdDate;
  const token = a.token?.label ?? null;
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!lookUp) {
      return;
    }
    let active = true;
    setLoad(cur => (cur.status === 'ready' ? cur : { status: 'loading' }));
    findPrescriptionOf({ patientId, doctorId, facilityId, date, token }).then(
      rx => {
        if (active) {
          setLoad({ status: 'ready', rx });
        }
      },
      e => {
        if (active) {
          setLoad(cur =>
            cur.status === 'ready'
              ? cur // a failed refresh keeps what's shown
              : {
                  status: 'error',
                  message: userMessage(e, 'Could not load the prescription.'),
                },
          );
        }
      },
    );
    return () => {
      active = false;
    };
  }, [
    lookUp,
    patientId,
    doctorId,
    facilityId,
    date,
    token,
    reloadKey,
    attempt,
  ]);

  if (lookUp && load.status === 'ready' && load.rx) {
    const rx = load.rx;
    return (
      <View testID="visit-prescription" style={styles.rxWrap}>
        <View style={styles.rxHeading}>
          <Text style={styles.rxTitle}>Prescription</Text>
          {rx.rxCode ? (
            <View style={styles.rxCodePill}>
              <Text style={styles.rxCode}>{rx.rxCode}</Text>
            </View>
          ) : null}
        </View>
        <PrescriptionDetails rx={rx} onBook={onBook} />
      </View>
    );
  }

  const slot = a.slotLabel ?? (a.slotTime ? formatSlotTime(a.slotTime) : null);
  const booking = [
    slot ? `Booked for ${slot}` : null,
    token ? `Token ${token}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // A visit without a digital prescription: the photos of the paper one.
  const photosOfVisit =
    a.visitId != null && (!lookUp || load.status === 'ready')
      ? a.visitId
      : null;

  return (
    <View style={styles.rxWrap}>
      <View testID="visit-card" style={styles.card}>
        <View style={styles.doctorRow}>
          <Avatar
            name={a.doctor.fullName}
            size={48}
            photo={a.doctor.photoPath}
          />
          <View style={styles.flex}>
            <Text style={styles.doctorName}>{a.doctor.fullName}</Text>
            <Text style={styles.muted}>
              {[a.department.name, a.facility.name].filter(Boolean).join(' · ')}
            </Text>
            {booking ? <Text style={styles.muted}>{booking}</Text> : null}
          </View>
        </View>
        <View testID="visit-rx-status" style={styles.status}>
          {!lookUp ? (
            <>
              <FileText size={18} color={colors.muted} />
              <Text style={styles.statusText}>
                No prescription for this appointment.
              </Text>
            </>
          ) : load.status === 'loading' ? (
            <>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.statusText}>Loading prescription…</Text>
            </>
          ) : load.status === 'error' ? (
            <>
              <Text style={styles.statusText}>{load.message}</Text>
              <Pressable
                testID="visit-rx-retry"
                onPress={() => setAttempt(n => n + 1)}
                hitSlop={8}
                accessibilityRole="button"
              >
                <Text style={styles.retry}>Try again</Text>
              </Pressable>
            </>
          ) : (
            <>
              <FileText size={18} color={colors.muted} />
              <Text style={styles.statusText}>
                No medicines were prescribed at this visit.
              </Text>
            </>
          )}
        </View>
      </View>
      {photosOfVisit != null ? (
        <PrescriptionPhotos visitId={photosOfVisit} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },

  // Prescription
  rxWrap: { gap: 12 },
  rxHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rxTitle: { fontSize: 18, fontWeight: '700', color: colors.navy },
  rxCodePill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: colors.primarySoft,
  },
  rxCode: { fontSize: 12, fontWeight: '700', color: colors.primary },

  // No prescription
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  doctorRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  doctorName: { fontSize: 17, fontWeight: '700', color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
    borderRadius: 10,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  statusText: { flex: 1, fontSize: 14, color: colors.text },
  retry: { fontSize: 14, fontWeight: '700', color: colors.primary },
});
