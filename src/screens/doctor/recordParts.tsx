// Pieces of a patient's record shared by the record (tabs) and one visit's
// screen: date square, labelled block, medicine with its doses, vitals chips
// and lab report card.

import React from 'react';
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { ExternalLink, FlaskConical, Pill } from 'lucide-react-native';
import type { LabReport, ReportFlag } from '../../api/patientHistory';
import type { PrescriptionItem } from '../../api/visits';
import { Tag } from '../../components/ListControls';
import { colors } from '../../theme/colors';
import { formatIsoDate } from '../common/patientListModel';
import { doseLabel, parseFrequency } from './prescriptionForm';
import { dateBlock, doseLine, type VitalItem } from './patientRecordHelpers';

const DOSE_TIMES = ['Morning', 'Afternoon', 'Night'];

/** "12 / AUG / 2026" on a tinted square. */
export function DateBlock({ iso }: { iso: string }) {
  const d = dateBlock(iso);
  return (
    <View
      style={styles.dateBlock}
      accessible
      accessibilityLabel={formatIsoDate(iso)}
    >
      <Text style={styles.dateDay}>{d.day}</Text>
      <Text style={styles.dateMonth}>{d.month.toUpperCase()}</Text>
      <Text style={styles.dateYear}>{d.year}</Text>
    </View>
  );
}

export function Block({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.block}>
      <Text style={styles.groupLabel}>{label}</Text>
      {children}
    </View>
  );
}

/** Name, form · days · timing, and the dose at each time of day. */
export function MedicineRow({ medicine: m }: { medicine: PrescriptionItem }) {
  const doses = parseFrequency(m.frequency);
  const known = doses.some(d => d > 0);
  const detail = [
    m.form,
    `${m.durationDays} ${m.durationDays === 1 ? 'day' : 'days'}`,
    m.timing,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View
      testID={`medicine-${m.id}`}
      style={styles.medicine}
      accessible
      accessibilityLabel={`${m.displayName}, ${doseLine(m)}`}
    >
      <View style={styles.medicineHead}>
        <View style={styles.pillIcon}>
          <Pill size={16} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.medicineName}>{m.displayName}</Text>
          <Text style={styles.mutedSmall}>{detail}</Text>
        </View>
      </View>
      {known ? (
        <View style={styles.doseRow}>
          {DOSE_TIMES.map((label, i) => {
            const on = doses[i] > 0;
            return (
              <View key={label} style={[styles.dose, on && styles.doseOn]}>
                <Text style={[styles.doseLabel, on && styles.doseTextOn]}>
                  {label}
                </Text>
                <Text style={[styles.doseValue, on && styles.doseTextOn]}>
                  {on ? doseLabel(doses[i]) : '—'}
                </Text>
              </View>
            );
          })}
        </View>
      ) : m.frequency ? (
        <Text style={styles.bodyText}>{m.frequency}</Text>
      ) : null}
      {m.instructions ? (
        <Text style={styles.instructions}>{m.instructions}</Text>
      ) : null}
    </View>
  );
}

export function VitalChips({ items }: { items: VitalItem[] }) {
  return (
    <View style={styles.tagRow}>
      {items.map(v => (
        <Tag
          key={v.key}
          text={`${v.label} ${v.value}`}
          bg={v.alert ? colors.alertSoft : colors.neutralSoft}
          fg={v.alert ? colors.alertText : colors.neutralText}
        />
      ))}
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

export function ReportCard({
  report: r,
  onLayout,
}: {
  report: LabReport;
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const flag = r.resultFlag ? FLAG_COLORS[r.resultFlag] : null;
  const open = async () => {
    try {
      await Linking.openURL(r.fileUrl ?? '');
    } catch {
      Alert.alert('Could not open the report', r.fileUrl ?? '');
    }
  };
  return (
    <View testID={`report-${r.id}`} style={styles.card} onLayout={onLayout}>
      <View style={styles.reportHead}>
        <View style={styles.reportIcon}>
          <FlaskConical size={18} color={colors.tealText} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.itemTitle} numberOfLines={2}>
            {r.name}
          </Text>
          <Text style={styles.mutedSmall}>{formatIsoDate(r.reportDate)}</Text>
        </View>
        {flag && r.resultFlag ? (
          <Tag
            text={r.resultFlag[0].toUpperCase() + r.resultFlag.slice(1)}
            bg={flag.bg}
            fg={flag.fg}
          />
        ) : null}
      </View>
      {r.resultSummary ? (
        <Text style={styles.reportSummary}>{r.resultSummary}</Text>
      ) : null}
      {r.fileUrl ? (
        <Pressable
          testID={`open-report-${r.id}`}
          onPress={open}
          style={({ pressed }) => [
            styles.openButton,
            pressed && styles.pressed,
          ]}
          accessibilityRole="link"
        >
          <ExternalLink size={15} color={colors.primary} />
          <Text style={styles.link}>Open report</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 6,
  },
  mutedSmall: { fontSize: 13, color: colors.muted },
  bodyText: { fontSize: 14, lineHeight: 20, color: colors.text },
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
  link: { fontSize: 14, fontWeight: '600', color: colors.primary },
  itemTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  dateBlock: {
    width: 54,
    paddingVertical: 6,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
  },
  dateDay: { fontSize: 20, fontWeight: '800', color: colors.primary },
  dateMonth: { fontSize: 11, fontWeight: '700', color: colors.primary },
  dateYear: { fontSize: 11, color: colors.muted },
  block: { gap: 6 },
  medicine: {
    gap: 8,
    borderRadius: 12,
    backgroundColor: colors.background,
    padding: 10,
  },
  medicineHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pillIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  medicineName: { fontSize: 15, fontWeight: '700', color: colors.text },
  doseRow: { flexDirection: 'row', gap: 6 },
  dose: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: colors.surface,
    paddingVertical: 5,
  },
  doseOn: { backgroundColor: colors.primarySoft },
  doseLabel: { fontSize: 11, color: colors.placeholder },
  doseValue: { fontSize: 15, fontWeight: '700', color: colors.placeholder },
  doseTextOn: { color: colors.primary },
  instructions: {
    fontSize: 13,
    fontStyle: 'italic',
    color: colors.neutralText,
  },
  reportHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  reportIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.tealSoft,
  },
  reportSummary: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    borderRadius: 10,
    backgroundColor: colors.background,
    padding: 10,
  },
  openButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    paddingVertical: 9,
  },
});
