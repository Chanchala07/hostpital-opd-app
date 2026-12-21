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
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  FileText,
  FlaskConical,
  Phone,
  Pill,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react-native';
import {
  getLabReports,
  getPatientProfile,
  getPrescriptionHistory,
  getVisitHistory,
  type LabReport,
  type PastPrescription,
  type PastVisit,
  type PatientProfile,
} from '../../api/patientHistory';
import { ErrorView, LoadingView } from '../../components/LoadStates';
import { Tag } from '../../components/ListControls';
import type { RootStackParamList } from '../../navigation/types';
import { colors } from '../../theme/colors';
import { userMessage } from '../../utils/errors';
import { formatIsoDate } from '../common/patientListModel';
import {
  dateBlock,
  medicinesCount,
  monthYear,
  realComplaint,
  reportsCount,
  visitsSummary,
  vitalItems,
} from './patientRecordHelpers';
import {
  Block,
  DateBlock,
  MedicineRow,
  ReportCard,
  VitalChips,
} from './recordParts';

type Props = NativeStackScreenProps<RootStackParamList, 'PatientRecord'>;

type Remote<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T };

type TabKey = 'prescriptions' | 'visits' | 'reports';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'prescriptions', label: 'Prescriptions' },
  { key: 'visits', label: 'Visits' },
  { key: 'reports', label: 'Reports' },
];

/** Space kept above an item the screen scrolls to, under the tabs. */
const SCROLL_GAP = 8;

/** Between the cards of a list (the visit timeline spans it). */
const LIST_GAP = 12;

/** Where a visit's dot sits: level with the visit's date. */
const RAIL_DOT_TOP = 18;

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

/**
 * Doctor: one patient's history at this clinic. On top, who they are and
 * what to watch for (allergies, conditions, latest vitals); below, tabs for
 * past prescriptions (the newest opened), the visit timeline and lab
 * reports. A visit links to its prescription and reports.
 */
export default function PatientRecordScreen({ navigation, route }: Props) {
  const { patientId } = route.params;
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<TabKey>('prescriptions');
  const [refreshing, setRefreshing] = useState(false);
  /** Prescriptions opened or closed by hand; the newest starts open. */
  const [opened, setOpened] = useState<Record<number, boolean>>({});

  const scroll = useRef<ScrollViewInstance>(null);
  const listY = useRef(0);
  const tabsHeight = useRef(0);
  /** testID of the card to scroll to once it is laid out. */
  const scrollTarget = useRef<string | null>(null);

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
  const rxItems: Remote<PastPrescription[]> =
    rx.status === 'ready' ? { status: 'ready', data: rx.data.items } : rx;
  const rxByVisit = new Map(
    rxItems.status === 'ready'
      ? rxItems.data.map(item => [item.visitId, item] as const)
      : [],
  );
  const reportsByVisit = new Map<number, LabReport[]>();
  if (reports.status === 'ready') {
    for (const r of reports.data) {
      if (r.visitId != null) {
        reportsByVisit.set(r.visitId, [
          ...(reportsByVisit.get(r.visitId) ?? []),
          r,
        ]);
      }
    }
  }
  const counts: Record<TabKey, number | null> = {
    prescriptions: rxItems.status === 'ready' ? rxItems.data.length : null,
    visits: visits.status === 'ready' ? visits.data.length : null,
    reports: reports.status === 'ready' ? reports.data.length : null,
  };

  const isOpen = (item: PastPrescription, index: number) =>
    opened[item.prescriptionId] ?? index === 0;

  /** Switches tab and scrolls to that card when it has been laid out. */
  const jumpTo = (next: TabKey, target: string) => {
    scrollTarget.current = target;
    setTab(next);
  };

  const onCardLayout = (target: string) => (e: LayoutChangeEvent) => {
    if (scrollTarget.current !== target) {
      return;
    }
    scrollTarget.current = null;
    scroll.current?.scrollTo({
      y: Math.max(
        0,
        listY.current +
          e.nativeEvent.layout.y -
          tabsHeight.current -
          SCROLL_GAP,
      ),
      animated: true,
    });
  };

  const call = async (phone: string) => {
    try {
      await Linking.openURL(`tel:${phone}`);
    } catch {
      Alert.alert('Could not start the call', phone);
    }
  };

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
          ref={scroll}
          stickyHeaderIndices={[1]}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              colors={[colors.primary]}
            />
          }
        >
          <View style={styles.overview}>
            <Summary patient={profile.data} onCall={call} />
            <HealthNotes patient={profile.data} />
            <LatestVitals patient={profile.data} />
          </View>

          <View
            style={styles.tabsBar}
            onLayout={e => {
              tabsHeight.current = e.nativeEvent.layout.height;
            }}
          >
            <RecordTabs value={tab} counts={counts} onChange={setTab} />
          </View>

          <View
            style={styles.list}
            onLayout={e => {
              listY.current = e.nativeEvent.layout.y;
            }}
          >
            {tab === 'prescriptions' ? (
              <SectionList
                remote={rxItems}
                icon={Pill}
                empty="No prescriptions at this clinic yet."
                onRetry={() => loadRx()}
                render={(item, index) => (
                  <PrescriptionCard
                    key={item.prescriptionId}
                    rx={item}
                    open={isOpen(item, index)}
                    onToggle={() =>
                      setOpened(prev => ({
                        ...prev,
                        [item.prescriptionId]: !isOpen(item, index),
                      }))
                    }
                    onLayout={onCardLayout(`rx-${item.prescriptionId}`)}
                  />
                )}
              />
            ) : tab === 'visits' ? (
              <SectionList
                remote={visits}
                icon={ClipboardList}
                empty="No visits yet."
                onRetry={() => loadVisits()}
                render={(item, index, all) => {
                  const visitRx = rxByVisit.get(item.visitId);
                  const visitReports = reportsByVisit.get(item.visitId) ?? [];
                  return (
                    <VisitItem
                      key={item.visitId}
                      visit={item}
                      first={index === 0}
                      last={index === all.length - 1}
                      rx={visitRx}
                      reportCount={visitReports.length}
                      onOpen={() =>
                        navigation.navigate('VisitDetail', {
                          patientId,
                          visitId: item.visitId,
                          patientName: p?.fullName,
                        })
                      }
                      onOpenRx={
                        visitRx
                          ? () => {
                              setOpened(prev => ({
                                ...prev,
                                [visitRx.prescriptionId]: true,
                              }));
                              jumpTo(
                                'prescriptions',
                                `rx-${visitRx.prescriptionId}`,
                              );
                            }
                          : undefined
                      }
                      onOpenReports={
                        visitReports.length
                          ? () =>
                              jumpTo('reports', `report-${visitReports[0].id}`)
                          : undefined
                      }
                    />
                  );
                }}
              />
            ) : (
              <SectionList
                remote={reports}
                icon={FileText}
                empty="No lab reports yet."
                onRetry={() => loadReports()}
                render={item => (
                  <ReportCard
                    key={item.id}
                    report={item}
                    onLayout={onCardLayout(`report-${item.id}`)}
                  />
                )}
              />
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

/** Visits, last visit and blood group at a glance; the phone to call. */
function Summary({
  patient: p,
  onCall,
}: {
  patient: PatientProfile;
  onCall: (phone: string) => void;
}) {
  const last = p.lastVisitDate ? dateBlock(p.lastVisitDate) : null;
  return (
    <View testID="record-summary" style={styles.card}>
      <View
        style={styles.stats}
        accessible
        accessibilityLabel={[
          visitsSummary(p),
          p.bloodGroup ? `Blood group ${p.bloodGroup}` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      >
        <Stat
          testID="stat-visits"
          label="Visits"
          value={String(p.visitCount)}
          caption={
            p.visitCount > 1 && p.firstVisitDate
              ? `since ${monthYear(p.firstVisitDate)}`
              : p.visitCount === 0
              ? 'none yet'
              : null
          }
        />
        <View style={styles.statDivider} />
        <Stat
          testID="stat-last-visit"
          label="Last visit"
          value={last ? `${last.day} ${last.month}` : '—'}
          caption={last?.year ?? null}
        />
        <View style={styles.statDivider} />
        <Stat
          testID="stat-blood"
          label="Blood group"
          value={p.bloodGroup ?? '—'}
          caption={p.bloodGroup ? null : 'not recorded'}
        />
      </View>
      {p.phone ? (
        <View style={styles.phoneRow}>
          <View style={styles.inline}>
            <Phone size={15} color={colors.muted} />
            <Text style={styles.phoneText}>{p.phone}</Text>
          </View>
          <Pressable
            testID="call-patient"
            onPress={() => onCall(p.phone ?? '')}
            hitSlop={8}
            style={({ pressed }) => [
              styles.callButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Call ${p.fullName}`}
          >
            <Phone size={14} color={colors.primary} />
            <Text style={styles.callText}>Call</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Stat({
  label,
  value,
  caption,
  testID,
}: {
  label: string;
  value: string;
  caption: string | null;
  testID: string;
}) {
  return (
    <View testID={testID} style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
      {caption ? <Text style={styles.statCaption}>{caption}</Text> : null}
    </View>
  );
}

/** Allergies always (they matter most), conditions and medicines if any. */
function HealthNotes({ patient: p }: { patient: PatientProfile }) {
  return (
    <View testID="record-health" style={styles.card}>
      <NoteGroup label="Allergies">
        {p.allergies.length ? (
          p.allergies.map(a => (
            <Tag
              key={`allergy-${a}`}
              text={a}
              bg={colors.alertSoft}
              fg={colors.alertText}
              border={colors.alertBorder}
            />
          ))
        ) : (
          <Tag
            text="No known allergies"
            bg={colors.successSoft}
            fg={colors.successText}
          />
        )}
      </NoteGroup>
      {p.conditions.length ? (
        <NoteGroup label="Conditions">
          {p.conditions.map(c => (
            <Tag
              key={`condition-${c}`}
              text={c}
              bg={colors.warningSoft}
              fg={colors.warningText}
              border={colors.warningBorder}
            />
          ))}
        </NoteGroup>
      ) : null}
      {p.currentMedicines.length ? (
        <NoteGroup label="Current medicines">
          {p.currentMedicines.map(m => (
            <Tag
              key={`medicine-${m}`}
              text={m}
              bg={colors.primarySoft}
              fg={colors.chipText}
            />
          ))}
        </NoteGroup>
      ) : null}
    </View>
  );
}

function NoteGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.noteGroup}>
      <Text style={styles.groupLabel}>{label}</Text>
      <View style={styles.tagRow}>{children}</View>
    </View>
  );
}

function LatestVitals({ patient: p }: { patient: PatientProfile }) {
  const items = vitalItems(p.latestVitals);
  if (!items.length) {
    return null;
  }
  const at = p.latestVitals?.recordedAt;
  return (
    <View testID="record-vitals" style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle}>Latest vitals</Text>
        {at ? <Text style={styles.mutedSmall}>{formatIsoDate(at)}</Text> : null}
      </View>
      <View style={styles.vitalGrid}>
        {items.map(v => (
          <View
            key={v.key}
            style={[styles.vitalTile, v.alert && styles.vitalTileAlert]}
          >
            <Text style={[styles.vitalLabel, v.alert && styles.alertText]}>
              {v.alert ? `${v.label} · Fever` : v.label}
            </Text>
            <Text style={[styles.vitalValue, v.alert && styles.alertText]}>
              {v.value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The three lists, each with its count; stays on top while scrolling. */
function RecordTabs({
  value,
  counts,
  onChange,
}: {
  value: TabKey;
  counts: Record<TabKey, number | null>;
  onChange: (key: TabKey) => void;
}) {
  return (
    <View style={styles.tabs}>
      {TABS.map(t => {
        const selected = t.key === value;
        const count = counts[t.key];
        return (
          <Pressable
            key={t.key}
            testID={`record-tab-${t.key}`}
            onPress={() => onChange(t.key)}
            style={[styles.tab, selected && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={
              count == null ? t.label : `${t.label}, ${count}`
            }
          >
            <Text
              style={[styles.tabText, selected && styles.tabTextOn]}
              numberOfLines={1}
            >
              {t.label}
            </Text>
            {count != null ? (
              <View style={[styles.badge, selected && styles.badgeOn]}>
                <Text
                  style={[styles.badgeText, selected && styles.badgeTextOn]}
                >
                  {count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function SectionList<T>({
  remote,
  icon: Icon,
  empty,
  onRetry,
  render,
}: {
  remote: Remote<T[]>;
  icon: LucideIcon;
  empty: string;
  onRetry: () => void;
  render: (item: T, index: number, all: T[]) => React.ReactNode;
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
      <View style={styles.empty}>
        <View style={styles.emptyIcon}>
          <Icon size={22} color={colors.placeholder} />
        </View>
        <Text testID="section-empty" style={styles.note}>
          {empty}
        </Text>
      </View>
    );
  }
  return <>{remote.data.map((item, i) => render(item, i, remote.data))}</>;
}

/** Closed: date, diagnosis, doctor, Rx code. Open: the whole prescription. */
function PrescriptionCard({
  rx,
  open,
  onToggle,
  onLayout,
}: {
  rx: PastPrescription;
  open: boolean;
  onToggle: () => void;
  onLayout: (e: LayoutChangeEvent) => void;
}) {
  const complaint = realComplaint(rx.complaint);
  const vitals = vitalItems(rx.vitals);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View
      testID={`rx-${rx.prescriptionId}`}
      style={styles.card}
      onLayout={onLayout}
    >
      <Pressable
        testID={`rx-${rx.prescriptionId}-toggle`}
        onPress={onToggle}
        style={styles.rxHead}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={open ? 'Hides the details' : 'Shows the details'}
      >
        <DateBlock iso={rx.date} />
        <View style={styles.flex}>
          <Text style={rx.diagnosis ? styles.itemTitle : styles.itemTitleMuted}>
            {rx.diagnosis ?? 'No diagnosis recorded'}
          </Text>
          <Text style={styles.mutedSmall}>
            {[rx.doctor.fullName, rx.doctor.departmentName]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Text style={styles.mutedSmall}>
            {[rx.rxCode, medicinesCount(rx.medicines.length)]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Chevron size={20} color={colors.muted} />
      </Pressable>

      {open ? (
        <View style={styles.rxBody}>
          {complaint ? (
            <Block label="Complaint">
              <Text style={styles.bodyText}>{complaint}</Text>
            </Block>
          ) : null}

          <Block label={`Medicines (${rx.medicines.length})`}>
            {rx.medicines.length ? (
              rx.medicines.map(m => <MedicineRow key={m.id} medicine={m} />)
            ) : (
              <Text style={styles.mutedSmall}>
                No medicines were prescribed.
              </Text>
            )}
          </Block>

          {rx.advice ? (
            <Block label="Advice">
              <Text style={styles.bodyText}>{rx.advice}</Text>
            </Block>
          ) : null}

          {rx.testsAdvised.length ? (
            <Block label="Tests advised">
              <View style={styles.tagRow}>
                {rx.testsAdvised.map(t => (
                  <Tag
                    key={t}
                    text={t}
                    bg={colors.tealSoft}
                    fg={colors.tealText}
                  />
                ))}
              </View>
            </Block>
          ) : null}

          {vitals.length ? (
            <Block label="Vitals at this visit">
              <VitalChips items={vitals} />
            </Block>
          ) : null}

          {rx.outcome ? (
            <Block label="Outcome">
              <Text style={styles.bodyText}>{rx.outcome}</Text>
            </Block>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** One visit on the timeline, linked to its prescription and reports. */
function VisitItem({
  visit: v,
  first,
  last,
  rx,
  reportCount,
  onOpen,
  onOpenRx,
  onOpenReports,
}: {
  visit: PastVisit;
  first: boolean;
  last: boolean;
  rx: PastPrescription | undefined;
  reportCount: number;
  /** The whole day of this visit (its own screen). */
  onOpen: () => void;
  onOpenRx?: () => void;
  onOpenReports?: () => void;
}) {
  const live = v.status === 'in_progress';
  const complaint = realComplaint(v.complaint);
  const vitals = vitalItems(v.vitals);
  return (
    <View testID={`visit-${v.visitId}`} style={styles.timelineRow}>
      <View style={styles.rail}>
        {first && last ? null : (
          <View
            style={[
              styles.railLine,
              first
                ? styles.railLineFirst
                : last
                ? styles.railLineLast
                : styles.railLineMid,
            ]}
          />
        )}
        <View style={[styles.dot, live && styles.dotLive]} />
      </View>
      <Pressable
        testID={`open-visit-${v.visitId}`}
        onPress={onOpen}
        style={({ pressed }) => [
          styles.card,
          styles.flex,
          styles.visitCard,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`Visit on ${formatIsoDate(v.date)}`}
        accessibilityHint="Opens everything about that day"
      >
        <View style={styles.rowBetween}>
          <Text style={styles.visitDate}>{formatIsoDate(v.date)}</Text>
          <View style={styles.inline}>
            {live ? (
              <Tag
                text="In consultation"
                bg={colors.primarySoft}
                fg={colors.primary}
              />
            ) : null}
            <ChevronRight size={18} color={colors.muted} />
          </View>
        </View>
        {v.diagnosis ? (
          <Text style={styles.itemTitle}>{v.diagnosis}</Text>
        ) : !live ? (
          <Text style={styles.itemTitleMuted}>No diagnosis recorded</Text>
        ) : null}
        {complaint ? (
          <Text style={styles.bodyText}>
            <Text style={styles.lead}>Complaint: </Text>
            {complaint}
          </Text>
        ) : null}
        <View style={styles.inline}>
          <Stethoscope size={14} color={colors.muted} />
          <Text style={styles.mutedSmall}>{v.doctorName}</Text>
        </View>
        {vitals.length ? <VitalChips items={vitals} /> : null}
        {onOpenRx || onOpenReports ? (
          <View style={styles.linkRow}>
            {onOpenRx && rx ? (
              <LinkButton
                testID={`visit-${v.visitId}-rx`}
                icon={Pill}
                text={rx.rxCode ? `Prescription ${rx.rxCode}` : 'Prescription'}
                onPress={onOpenRx}
              />
            ) : null}
            {onOpenReports ? (
              <LinkButton
                testID={`visit-${v.visitId}-reports`}
                icon={FlaskConical}
                text={reportsCount(reportCount)}
                onPress={onOpenReports}
              />
            ) : null}
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

function LinkButton({
  testID,
  icon: Icon,
  text,
  onPress,
}: {
  testID: string;
  icon: LucideIcon;
  text: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
      accessibilityRole="button"
    >
      <Icon size={14} color={colors.primary} />
      <Text style={styles.linkButtonText}>{text}</Text>
      <ChevronRight size={14} color={colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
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

  overview: { paddingHorizontal: 16, paddingTop: 16, gap: 12 },
  list: { paddingHorizontal: 16, gap: LIST_GAP },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 6,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  mutedSmall: { fontSize: 13, color: colors.muted },
  bodyText: { fontSize: 14, lineHeight: 20, color: colors.text },
  lead: { fontWeight: '700' },
  alertText: { color: colors.alertText },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  groupLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.muted,
  },

  // Summary
  stats: { flexDirection: 'row', alignItems: 'stretch' },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  statDivider: { width: 1, backgroundColor: colors.border },
  statLabel: { fontSize: 12, color: colors.muted },
  statValue: {
    marginTop: 4,
    fontSize: 18,
    fontWeight: '800',
    color: colors.navy,
  },
  statCaption: { marginTop: 1, fontSize: 12, color: colors.muted },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  phoneText: { fontSize: 15, color: colors.text },
  callButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  callText: { fontSize: 14, fontWeight: '700', color: colors.primary },

  // Health notes
  noteGroup: { gap: 6, paddingVertical: 2 },

  // Latest vitals
  vitalGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  vitalTile: {
    flexGrow: 1,
    flexBasis: '30%',
    borderRadius: 10,
    backgroundColor: colors.background,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  vitalTileAlert: { backgroundColor: colors.alertSoft },
  vitalLabel: { fontSize: 12, color: colors.muted },
  vitalValue: {
    marginTop: 2,
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },

  // Tabs
  tabsBar: {
    backgroundColor: colors.background,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
  },
  tabs: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.neutralSoft,
    padding: 4,
    gap: 4,
  },
  // Sized by their labels; with large text they shrink and cut the label.
  tab: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 10,
    paddingHorizontal: 8,
  },
  tabOn: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  tabText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.muted,
  },
  tabTextOn: { color: colors.navy, fontWeight: '700' },
  badge: {
    minWidth: 20,
    borderRadius: 999,
    backgroundColor: colors.border,
    paddingHorizontal: 6,
    paddingVertical: 1,
    alignItems: 'center',
  },
  badgeOn: { backgroundColor: colors.primary },
  badgeText: { fontSize: 12, fontWeight: '700', color: colors.neutralText },
  badgeTextOn: { color: colors.white },

  // Lists
  note: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  noteRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  link: { fontSize: 14, fontWeight: '600', color: colors.primary },
  empty: { alignItems: 'center', gap: 10, paddingVertical: 28 },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.neutralSoft,
  },
  itemTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  itemTitleMuted: {
    fontSize: 15,
    fontWeight: '600',
    fontStyle: 'italic',
    color: colors.muted,
  },

  // Prescription
  rxHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rxBody: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 14,
  },

  // Visits
  timelineRow: { flexDirection: 'row', gap: 10 },
  rail: { width: 14, alignItems: 'center' },
  dot: {
    marginTop: RAIL_DOT_TOP,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.surface,
  },
  dotLive: { borderColor: colors.primary, backgroundColor: colors.primary },
  // The line reaches across the gap to the next visit.
  railLine: {
    position: 'absolute',
    left: 6,
    width: 2,
    backgroundColor: colors.primaryBorder,
  },
  railLineFirst: { top: RAIL_DOT_TOP + 6, bottom: -LIST_GAP },
  railLineMid: { top: 0, bottom: -LIST_GAP },
  railLineLast: { top: 0, height: RAIL_DOT_TOP + 6 },
  visitCard: { gap: 6 },
  visitDate: { fontSize: 13, fontWeight: '700', color: colors.muted },
  linkRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  linkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  linkButtonText: { fontSize: 13, fontWeight: '600', color: colors.primary },
});
