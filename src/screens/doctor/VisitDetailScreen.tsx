// Doctor · patient record → Visits tab → one visit: everything about that day
// in one screen. The booking, the consultation notes, the prescription, the
// follow-up and the lab reports of that visit. The camera at the top takes a
// photo of the paper prescription and keeps it with the visit.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Stethoscope } from 'lucide-react-native';
import { getVisitDetail, type VisitDetail } from '../../api/patientHistory';
import { Card } from '../../components/FormControls';
import { Tag } from '../../components/ListControls';
import { ErrorView, LoadingView } from '../../components/LoadStates';
import type { RootStackParamList } from '../../navigation/types';
import { colors } from '../../theme/colors';
import { userMessage } from '../../utils/errors';
import { formatIsoDate } from '../common/patientListModel';
import {
  feeLabel,
  medicinesCount,
  realComplaint,
  reportsCount,
} from './patientRecordHelpers';
import { Block, DateBlock, MedicineRow, ReportCard } from './recordParts';
import {
  CameraButton,
  PhotosCard,
  PhotoViewer,
  useVisitPhotos,
} from './VisitPhotos';

type Props = NativeStackScreenProps<RootStackParamList, 'VisitDetail'>;

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; visit: VisitDetail };

export default function VisitDetailScreen({ navigation, route }: Props) {
  const { patientId, visitId, patientName } = route.params;
  const insets = useSafeAreaInsets();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const photos = useVisitPhotos(patientId, visitId);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** quiet: pull to refresh keeps what is shown if it fails. */
  const fetchVisit = useCallback(
    async (quiet = false) => {
      if (!quiet) {
        setLoad({ status: 'loading' });
      }
      try {
        const visit = await getVisitDetail(patientId, visitId);
        if (mounted.current) {
          setLoad({ status: 'ready', visit });
        }
      } catch (e) {
        if (mounted.current && !quiet) {
          setLoad({
            status: 'error',
            message: userMessage(e, 'Could not load this visit.'),
          });
        }
      }
    },
    [patientId, visitId],
  );

  useEffect(() => {
    fetchVisit();
  }, [fetchVisit]);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchVisit(true), photos.fetchPhotos(true)]);
    if (mounted.current) {
      setRefreshing(false);
    }
  };

  const v = load.status === 'ready' ? load.visit : null;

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
            {v ? `Visit on ${formatIsoDate(v.visitDate)}` : 'Visit'}
          </Text>
          {patientName ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {patientName}
            </Text>
          ) : null}
        </View>
        {v ? (
          <CameraButton
            uploadingFrom={photos.uploadingFrom}
            onPress={() => photos.addPhoto('camera')}
          />
        ) : null}
      </View>

      {load.status === 'loading' ? (
        <LoadingView label="Loading the visit…" testID="visit-loading" />
      ) : load.status === 'error' ? (
        <ErrorView
          message={load.message}
          onRetry={() => fetchVisit()}
          testID="visit-error"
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
          <VisitBody
            visit={load.visit}
            photos={
              <PhotosCard
                photos={photos.photos}
                uploadingUri={photos.uploading}
                imageKey={photos.imageKey}
                onOpen={photos.setViewing}
                onRetry={() => photos.fetchPhotos()}
                onImageError={photos.onImageError}
              />
            }
          />
        </ScrollView>
      )}

      <PhotoViewer
        photo={photos.viewing}
        topInset={insets.top}
        onClose={() => photos.setViewing(null)}
        onDelete={photos.confirmRemove}
      />
    </View>
  );
}

function VisitBody({
  visit: v,
  photos,
}: {
  visit: VisitDetail;
  /** The prescription photos card, shown under the prescription. */
  photos: React.ReactNode;
}) {
  const live = v.status === 'in_progress';
  const a = v.appointment;
  const complaint = realComplaint(v.complaint);
  const reason = realComplaint(a?.reason);
  const rx = v.prescription;

  return (
    <>
      {/* Who saw them, what it was */}
      <View testID="visit-summary" style={styles.card}>
        <View style={styles.summaryRow}>
          <DateBlock iso={v.visitDate} />
          <View style={styles.flex}>
            <Text
              style={v.diagnosis ? styles.itemTitle : styles.itemTitleMuted}
            >
              {v.diagnosis ??
                (live ? 'In consultation' : 'No diagnosis recorded')}
            </Text>
            <View style={styles.inline}>
              <Stethoscope size={14} color={colors.muted} />
              <Text style={styles.mutedSmall}>
                {[v.doctor.fullName, v.doctor.departmentName]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <View style={styles.tagRow}>
              {a?.token ? (
                <Tag
                  text={`Token ${a.token}`}
                  bg={colors.primarySoft}
                  fg={colors.primary}
                />
              ) : null}
              <Tag
                text={live ? 'In consultation' : 'Completed'}
                bg={live ? colors.warningSoft : colors.successSoft}
                fg={live ? colors.warningText : colors.successText}
              />
            </View>
          </View>
        </View>
      </View>

      {/* Why they came */}
      {a ? (
        <Card title="Booking">
          <View testID="visit-booking" style={styles.rows}>
            {a.visitTypeLabel ? (
              <Row label="Visit type" value={a.visitTypeLabel} />
            ) : null}
            {reason ? <Row label="Reason" value={reason} /> : null}
            {a.fee ? <Row label="Fee" value={feeLabel(a.fee)} /> : null}
            {a.symptoms.length ? (
              <Block label="Symptoms">
                <View style={styles.tagRow}>
                  {a.symptoms.map(s => (
                    <Tag
                      key={s}
                      text={s}
                      bg={colors.neutralSoft}
                      fg={colors.neutralText}
                    />
                  ))}
                </View>
              </Block>
            ) : null}
            {a.patientNote ? (
              <Block label="Note from the patient">
                <Text style={styles.bodyText}>{a.patientNote}</Text>
              </Block>
            ) : null}
            <Text style={styles.mutedSmall}>{a.appointmentCode}</Text>
          </View>
        </Card>
      ) : null}

      {/* What the doctor wrote */}
      <Card title="Consultation">
        <View testID="visit-notes" style={styles.rows}>
          {complaint ? (
            <Block label="Complaint">
              <Text style={styles.bodyText}>{complaint}</Text>
            </Block>
          ) : null}
          <Block label="Diagnosis">
            <Text style={v.diagnosis ? styles.bodyText : styles.mutedSmall}>
              {v.diagnosis ?? 'Not recorded'}
            </Text>
          </Block>
          {v.advice ? (
            <Block label="Advice">
              <Text style={styles.bodyText}>{v.advice}</Text>
            </Block>
          ) : null}
          {v.testsAdvised.length ? (
            <Block label="Tests advised">
              <View style={styles.tagRow}>
                {v.testsAdvised.map(t => (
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
          {v.outcome ? (
            <Block label="Outcome">
              <Text style={styles.bodyText}>{v.outcome}</Text>
            </Block>
          ) : null}
        </View>
      </Card>

      <Card
        title={rx?.rxCode ? `Prescription ${rx.rxCode}` : 'Prescription'}
        subtitle={rx ? medicinesCount(rx.items.length) : undefined}
        right={
          rx?.status === 'draft' ? (
            <Tag text="Draft" bg={colors.warningSoft} fg={colors.warningText} />
          ) : null
        }
      >
        <View testID="visit-prescription" style={styles.rows}>
          {rx && rx.items.length ? (
            rx.items.map(m => <MedicineRow key={m.id} medicine={m} />)
          ) : (
            <Text style={styles.mutedSmall}>
              {rx
                ? 'No medicines were prescribed.'
                : 'No prescription for this visit.'}
            </Text>
          )}
        </View>
      </Card>

      {photos}

      {v.followUp ? (
        <Card title="Follow-up">
          <View testID="visit-follow-up" style={styles.rows}>
            <Row label="Date" value={formatIsoDate(v.followUp.date)} />
            {v.followUp.appointment ? (
              <Row
                label="Appointment"
                value={[
                  v.followUp.appointment.token,
                  v.followUp.appointment.slotLabel,
                  v.followUp.appointment.statusLabel,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            ) : (
              <Text style={styles.mutedSmall}>No appointment booked yet.</Text>
            )}
          </View>
        </Card>
      ) : null}

      <Card
        title="Lab reports"
        subtitle={v.reports.length ? reportsCount(v.reports.length) : undefined}
      >
        <View testID="visit-reports" style={styles.rows}>
          {v.reports.length ? (
            v.reports.map(r => <ReportCard key={r.id} report={r} />)
          ) : (
            <Text style={styles.mutedSmall}>No reports for this visit.</Text>
          )}
        </View>
      </Card>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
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
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemTitle: { fontSize: 17, fontWeight: '700', color: colors.navy },
  itemTitleMuted: {
    fontSize: 15,
    fontWeight: '600',
    fontStyle: 'italic',
    color: colors.muted,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  mutedSmall: { fontSize: 13, color: colors.muted },
  bodyText: { fontSize: 14, lineHeight: 20, color: colors.text },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  rows: { gap: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  rowLabel: { fontSize: 14, color: colors.muted },
  rowValue: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'right',
  },
});
