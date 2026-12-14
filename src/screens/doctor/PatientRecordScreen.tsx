import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ExternalLink, Phone } from 'lucide-react-native';
import {
  getLabReports,
  getPatientProfile,
  getPrescriptionHistory,
  getVisitHistory,
  type LabReport,
  type PastPrescription,
  type PastVisit,
  type PatientProfile,
  type ReportFlag,
} from '../../api/patientHistory';
import { ErrorView, LoadingView } from '../../components/LoadStates';
import { SegmentedTabs, Tag } from '../../components/ListControls';
import type { RootStackParamList } from '../../navigation/types';
import { colors } from '../../theme/colors';
import { userMessage } from '../../utils/errors';
import { formatIsoDate } from '../common/patientListModel';
import { doseLine, visitsSummary, vitalsLine } from './patientRecordHelpers';

type Props = NativeStackScreenProps<RootStackParamList, 'PatientRecord'>;

type Remote<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T };

type TabKey = 'prescriptions' | 'visits' | 'reports';

/**
 * Loads one part of the record. A failed background refresh keeps what is
 * shown; a first load that fails shows why.
 */
function useRemote<T>(fetcher: () => Promise<T>, fallback: string) {
  const [state, setState] = useState<Remote<T>>({ status: 'loading' });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const load = useCallback(
    async (quiet = false) => {
      if (!quiet) {
        setState({ status: 'loading' });
      }
      try {
        const data = await fetcher();
        if (mounted.current) {
          setState({ status: 'ready', data });
        }
      } catch (e) {
        if (mounted.current) {
          setState(prev =>
            quiet && prev.status === 'ready'
              ? prev
              : { status: 'error', message: userMessage(e, fallback) },
          );
        }
      }
    },
    [fetcher, fallback],
  );

  useEffect(() => {
    load();
  }, [load]);

  return [state, load] as const;
}

/** Doctor: one patient's history at this clinic. */
export default function PatientRecordScreen({ navigation, route }: Props) {
  const { patientId } = route.params;
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<TabKey>('prescriptions');
  const [refreshing, setRefreshing] = useState(false);

  const [profile, loadProfile] = useRemote(
    useCallback(() => getPatientProfile(patientId), [patientId]),
    'Could not load this patient.',
  );
  const [rx, loadRx] = useRemote(
    useCallback(() => getPrescriptionHistory(patientId), [patientId]),
    'Could not load prescriptions.',
  );
  const [visits, loadVisits] = useRemote(
    useCallback(() => getVisitHistory(patientId), [patientId]),
    'Could not load visits.',
  );
  const [reports, loadReports] = useRemote(
    useCallback(() => getLabReports(patientId), [patientId]),
    'Could not load lab reports.',
  );

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([
      loadProfile(true),
      loadRx(true),
      loadVisits(true),
      loadReports(true),
    ]);
    setRefreshing(false);
  };

  const p = profile.status === 'ready' ? profile.data : null;
  const count = (r: Remote<unknown[]>) =>
    r.status === 'ready' ? ` (${r.data.length})` : '';
  const rxItems: Remote<PastPrescription[]> =
    rx.status === 'ready' ? { status: 'ready', data: rx.data.items } : rx;

  return (
    <View style={styles.screen}>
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
          <Text style={styles.title} numberOfLines={1}>
            {p?.fullName ?? 'Patient record'}
          </Text>
          {p ? (
            <Text style={styles.subtitle}>
              {[p.ageGender, p.patientCode].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
        </View>
      </View>

      {profile.status === 'loading' ? (
        <LoadingView label="Loading the record…" testID="record-loading" />
      ) : profile.status === 'error' ? (
        <ErrorView
          message={profile.message}
          onRetry={() => loadProfile()}
          testID="record-error"
        />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 24 },
          ]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              colors={[colors.primary]}
            />
          }
        >
          <Summary patient={profile.data} />

          <SegmentedTabs
            testIDPrefix="record-tab"
            options={[
              { key: 'prescriptions', label: `Prescriptions${count(rxItems)}` },
              { key: 'visits', label: `Visits${count(visits)}` },
              { key: 'reports', label: `Reports${count(reports)}` },
            ]}
            value={tab}
            onChange={setTab}
          />

          {tab === 'prescriptions' ? (
            <SectionList
              remote={rxItems}
              empty="No prescriptions at this clinic yet."
              onRetry={() => loadRx()}
              render={item => (
                <PrescriptionCard key={item.prescriptionId} rx={item} />
              )}
            />
          ) : tab === 'visits' ? (
            <SectionList
              remote={visits}
              empty="No visits yet."
              onRetry={() => loadVisits()}
              render={item => <VisitCard key={item.visitId} visit={item} />}
            />
          ) : (
            <SectionList
              remote={reports}
              empty="No lab reports yet."
              onRetry={() => loadReports()}
              render={item => <ReportCard key={item.id} report={item} />}
            />
          )}
        </ScrollView>
      )}
    </View>
  );
}

/** Who they are: contact, blood group, visits, allergies, conditions, vitals. */
function Summary({ patient: p }: { patient: PatientProfile }) {
  const vitals = vitalsLine(p.latestVitals);
  return (
    <View testID="record-summary" style={styles.card}>
      <View style={styles.infoRow}>
        {p.phone ? (
          <View style={styles.inline}>
            <Phone size={14} color={colors.muted} />
            <Text style={styles.infoText}>{p.phone}</Text>
          </View>
        ) : null}
        {p.bloodGroup ? (
          <Text style={styles.infoText}>{`Blood ${p.bloodGroup}`}</Text>
        ) : null}
      </View>
      <Text testID="record-visits" style={styles.infoStrong}>
        {visitsSummary(p)}
      </Text>

      <View style={styles.tagRow}>
        {p.allergies.length ? (
          p.allergies.map(a => (
            <Tag
              key={`allergy-${a}`}
              text={`Allergy: ${a}`}
              bg={colors.alertSoft}
              fg={colors.alertText}
              border={colors.alertBorder}
            />
          ))
        ) : (
          <Text style={styles.muted}>No known allergies</Text>
        )}
        {p.conditions.map(c => (
          <Tag
            key={`condition-${c}`}
            text={c}
            bg={colors.warningSoft}
            fg={colors.warningText}
          />
        ))}
      </View>

      {p.currentMedicines.length ? (
        <Text style={styles.infoText}>
          <Text style={styles.lead}>Current medicines: </Text>
          {p.currentMedicines.join(', ')}
        </Text>
      ) : null}
      {vitals ? (
        <Text
          style={[styles.infoText, p.latestVitals?.hasFever && styles.fever]}
        >
          <Text style={styles.lead}>Latest vitals: </Text>
          {vitals}
        </Text>
      ) : null}
    </View>
  );
}

function SectionList<T>({
  remote,
  empty,
  onRetry,
  render,
}: {
  remote: Remote<T[]>;
  empty: string;
  onRetry: () => void;
  render: (item: T) => React.ReactNode;
}) {
  if (remote.status === 'loading') {
    return <Text style={styles.note}>Loading…</Text>;
  }
  if (remote.status === 'error') {
    return (
      <View testID="section-error" style={styles.noteRow}>
        <Text style={styles.note}>{remote.message}</Text>
        <Pressable
          testID="section-retry"
          onPress={onRetry}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={styles.link}>Try again</Text>
        </Pressable>
      </View>
    );
  }
  if (remote.data.length === 0) {
    return (
      <Text testID="section-empty" style={styles.note}>
        {empty}
      </Text>
    );
  }
  return <>{remote.data.map(render)}</>;
}

function PrescriptionCard({ rx }: { rx: PastPrescription }) {
  const vitals = vitalsLine(rx.vitals);
  return (
    <View testID={`rx-${rx.prescriptionId}`} style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle}>{formatIsoDate(rx.date)}</Text>
        {rx.rxCode ? <Text style={styles.muted}>{rx.rxCode}</Text> : null}
      </View>
      <Text style={styles.muted}>
        {[rx.doctor.fullName, rx.doctor.departmentName]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {rx.complaint ? (
        <Text style={styles.infoText}>
          <Text style={styles.lead}>Complaint: </Text>
          {rx.complaint}
        </Text>
      ) : null}
      <Text style={styles.diagnosis}>{rx.diagnosis ?? 'No diagnosis'}</Text>
      {rx.outcome ? <Text style={styles.muted}>{rx.outcome}</Text> : null}

      {rx.medicines.length ? (
        <View style={styles.medicines}>
          {rx.medicines.map(m => (
            <View key={m.id} style={styles.medicine}>
              <Text style={styles.medicineName}>{m.displayName}</Text>
              <Text style={styles.muted}>{doseLine(m)}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.muted}>No medicines</Text>
      )}

      {rx.advice ? (
        <Text style={styles.infoText}>
          <Text style={styles.lead}>Advice: </Text>
          {rx.advice}
        </Text>
      ) : null}
      {rx.testsAdvised.length ? (
        <Text style={styles.infoText}>
          <Text style={styles.lead}>Tests: </Text>
          {rx.testsAdvised.join(', ')}
        </Text>
      ) : null}
      {vitals ? (
        <Text style={[styles.muted, rx.vitals?.hasFever && styles.fever]}>
          {vitals}
        </Text>
      ) : null}
    </View>
  );
}

function VisitCard({ visit: v }: { visit: PastVisit }) {
  const vitals = vitalsLine(v.vitals);
  const open = v.status === 'in_progress';
  return (
    <View testID={`visit-${v.visitId}`} style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle}>{formatIsoDate(v.date)}</Text>
        {open ? (
          <Tag
            text="In consultation"
            bg={colors.primarySoft}
            fg={colors.primary}
          />
        ) : null}
      </View>
      {!open ? (
        <Text style={styles.diagnosis}>
          {v.label ?? v.complaint ?? 'Visit'}
        </Text>
      ) : null}
      {v.complaint && v.complaint !== v.label ? (
        <Text style={styles.infoText}>
          <Text style={styles.lead}>Complaint: </Text>
          {v.complaint}
        </Text>
      ) : null}
      <Text style={styles.muted}>{v.doctorName}</Text>
      {vitals ? (
        <Text style={[styles.muted, v.hasFever && styles.fever]}>{vitals}</Text>
      ) : null}
    </View>
  );
}

const FLAG_COLORS: Record<ReportFlag, { bg: string; fg: string }> = {
  normal: { bg: colors.successSoft, fg: colors.successText },
  negative: { bg: colors.successSoft, fg: colors.successText },
  abnormal: { bg: colors.alertSoft, fg: colors.alertText },
  positive: { bg: colors.alertSoft, fg: colors.alertText },
  high: { bg: colors.warningSoft, fg: colors.warningText },
  low: { bg: colors.warningSoft, fg: colors.warningText },
};

function ReportCard({ report: r }: { report: LabReport }) {
  const flag = r.resultFlag ? FLAG_COLORS[r.resultFlag] : null;
  const open = async () => {
    try {
      await Linking.openURL(r.fileUrl ?? '');
    } catch {
      Alert.alert('Could not open the report', r.fileUrl ?? '');
    }
  };
  return (
    <View testID={`report-${r.id}`} style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={[styles.cardTitle, styles.flex]} numberOfLines={2}>
          {r.name}
        </Text>
        {flag && r.resultFlag ? (
          <Tag
            text={r.resultFlag[0].toUpperCase() + r.resultFlag.slice(1)}
            bg={flag.bg}
            fg={flag.fg}
          />
        ) : null}
      </View>
      <Text style={styles.muted}>{formatIsoDate(r.reportDate)}</Text>
      {r.resultSummary ? (
        <Text style={styles.infoText}>{r.resultSummary}</Text>
      ) : null}
      {r.fileUrl ? (
        <Pressable
          testID={`open-report-${r.id}`}
          onPress={open}
          hitSlop={8}
          style={styles.inline}
          accessibilityRole="link"
        >
          <ExternalLink size={14} color={colors.primary} />
          <Text style={styles.link}>Open report</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  title: { fontSize: 20, fontWeight: '700', color: colors.navy },
  subtitle: { marginTop: 1, fontSize: 13, color: colors.muted },
  content: { padding: 16, gap: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 6,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  infoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  infoText: { fontSize: 14, lineHeight: 20, color: colors.text },
  infoStrong: { fontSize: 14, fontWeight: '700', color: colors.navy },
  lead: { fontWeight: '700' },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  muted: { fontSize: 13, color: colors.muted },
  fever: { color: colors.danger, fontWeight: '600' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  diagnosis: { fontSize: 16, fontWeight: '700', color: colors.navy },
  medicines: {
    marginTop: 2,
    gap: 8,
    borderRadius: 12,
    backgroundColor: colors.background,
    padding: 10,
  },
  medicine: { gap: 1 },
  medicineName: { fontSize: 14, fontWeight: '600', color: colors.text },
  note: { fontSize: 14, color: colors.muted },
  noteRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  link: { fontSize: 14, fontWeight: '600', color: colors.primary },
});
