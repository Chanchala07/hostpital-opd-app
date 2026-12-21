import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Download, Share2 } from 'lucide-react-native';
import {
  getMyPrescription,
  type MyPrescriptionDetail,
} from '../../api/myPrescriptions';
import { ErrorView, LoadingView } from '../../components/LoadStates';
import type { RootStackParamList } from '../../navigation/types';
import { colors } from '../../theme/colors';
import { userMessage } from '../../utils/errors';
import { comingSoon, formatShortDate } from '../../utils/format';
import { dateOf, longDate } from './myPrescriptionHelpers';
import PrescriptionDetails, { daysText } from './PrescriptionDetails';

type Props = NativeStackScreenProps<RootStackParamList, 'Prescription'>;

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; rx: MyPrescriptionDetail };

function shareText(rx: MyPrescriptionDetail): string {
  const followUp = rx.followUpDate
    ? `Follow-up: ${formatShortDate(dateOf(rx.followUpDate))}`
    : null;
  return [
    `${['Prescription', rx.rxCode].filter(Boolean).join(' ')} · ${longDate(
      rx.date,
    )}`,
    `${rx.doctor.fullName}${
      rx.doctor.departmentName ? ` (${rx.doctor.departmentName})` : ''
    }`,
    `For ${rx.patient.fullName}`,
    rx.diagnosis ? `Diagnosis: ${rx.diagnosis}` : null,
    '',
    ...rx.medicines.map(m =>
      [
        `• ${m.displayName}: ${m.frequency}`,
        daysText(m.durationDays),
        m.timing?.toLowerCase(),
        m.instructions,
      ]
        .filter(Boolean)
        .join(', '),
    ),
    rx.advice ? `\nAdvice: ${rx.advice}` : null,
    rx.testsAdvised.length ? `Tests: ${rx.testsAdvised.join(', ')}` : null,
    followUp,
  ]
    .filter(line => line !== null)
    .join('\n');
}

/** Patient: one prescription from a past (or today's) visit. */
export default function PrescriptionScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { prescriptionId } = route.params;
  const [load, setLoad] = useState<Load>({ status: 'loading' });

  const fetchRx = useCallback(async () => {
    setLoad({ status: 'loading' });
    try {
      setLoad({ status: 'ready', rx: await getMyPrescription(prescriptionId) });
    } catch (e) {
      setLoad({
        status: 'error',
        message: userMessage(e, 'Could not load this prescription.'),
      });
    }
  }, [prescriptionId]);

  useEffect(() => {
    fetchRx();
  }, [fetchRx]);

  const rx = load.status === 'ready' ? load.rx : null;

  const share = async () => {
    if (!rx) {
      return;
    }
    try {
      await Share.share({
        title: `Prescription ${rx.rxCode ?? ''}`.trim(),
        message: shareText(rx),
      });
    } catch {
      // Sharing was cancelled or isn't available; nothing to do.
    }
  };

  return (
    <View style={styles.screen}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable
          testID="back"
          onPress={() => navigation.goBack()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ArrowLeft size={22} color={colors.text} />
        </Pressable>
        <View style={styles.flex}>
          <Text style={styles.title}>Prescription</Text>
          {rx ? (
            <Text style={styles.subtitle}>
              {[longDate(rx.date), rx.rxCode].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
        </View>
        <Pressable
          testID="download"
          onPress={() => comingSoon('Download PDF')}
          style={({ pressed }) => [
            styles.iconButton,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Download prescription"
        >
          <Download size={20} color={colors.text} />
        </Pressable>
      </View>

      {load.status === 'loading' ? (
        <LoadingView label="Loading prescription…" />
      ) : load.status === 'error' ? (
        <ErrorView message={load.message} onRetry={fetchRx} />
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            <PrescriptionDetails
              rx={load.rx}
              onBook={() => navigation.navigate('BookAppointment')}
            />
          </ScrollView>
          {/* Actions */}
          <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
            <Pressable
              testID="share"
              onPress={share}
              style={({ pressed }) => [
                styles.footerButton,
                styles.shareButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
            >
              <Share2 size={18} color={colors.text} />
              <Text style={styles.shareText}>Share</Text>
            </Pressable>
            <Pressable
              testID="pharmacy"
              onPress={() => comingSoon('Get from pharmacy')}
              style={({ pressed }) => [
                styles.footerButton,
                styles.pharmacyButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
            >
              <Text style={styles.pharmacyText}>Get from pharmacy</Text>
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  pressed: { opacity: 0.8 },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 20, fontWeight: '700', color: colors.navy },
  subtitle: { marginTop: 1, fontSize: 13, color: colors.muted },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  content: { padding: 16, gap: 12, paddingBottom: 24 },

  // Footer
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerButton: {
    flex: 1,
    height: 50,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shareButton: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  shareText: { fontSize: 15, fontWeight: '600', color: colors.text },
  pharmacyButton: { backgroundColor: colors.primary },
  pharmacyText: { fontSize: 15, fontWeight: '700', color: colors.white },
});
