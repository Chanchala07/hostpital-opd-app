import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Bell } from 'lucide-react-native';
import type { LiveQueue, LiveQueueRow } from '../../api/myAppointments';
import { colors } from '../../theme/colors';

const WHO: Record<LiveQueueRow['who'], string> = {
  patient: 'Patient',
  you: 'You',
  after_you: 'After you',
};

const CHIP: Record<LiveQueueRow['status'], { bg: string; fg: string }> = {
  with_doctor: { bg: colors.successSoft, fg: colors.successText },
  called: { bg: colors.successSoft, fg: colors.successText },
  next: { bg: colors.warningSoft, fg: colors.warningText },
  waiting: { bg: colors.neutralSoft, fg: colors.neutralText },
  not_arrived: { bg: colors.slotDisabled, fg: colors.placeholder },
};

/**
 * Patient: today's queue of the doctor around me. Only tokens, never other
 * patients' names: they show as "Patient" / "After you".
 */
export default function LiveQueueCard({
  queue,
  room,
  note,
}: {
  queue: LiveQueue;
  /** "Room 103" */
  room: string | null;
  /** Under the list, e.g. "We'll notify you when 1 patient is ahead." */
  note: string;
}) {
  // A long line is folded after the 2nd row ("12 more").
  const before = queue.hiddenAhead > 0 ? queue.rows.slice(0, 2) : queue.rows;
  const after = queue.hiddenAhead > 0 ? queue.rows.slice(2) : [];

  return (
    <View style={styles.card} testID="live-queue">
      <View style={styles.header}>
        <Text style={styles.title}>
          {room ? `Live queue · ${room}` : 'Live queue'}
        </Text>
        {queue.nowServing ? (
          <Text style={styles.now} testID="live-now-serving">
            {'Now: '}
            <Text style={styles.nowToken}>{queue.nowServing}</Text>
          </Text>
        ) : null}
      </View>

      <View style={styles.list}>
        {before.map((r, i) => (
          <Row key={`${r.token}-${i}`} row={r} />
        ))}
        {queue.hiddenAhead > 0 ? (
          <Text style={styles.more} testID="live-more">
            {`· · ·  ${queue.hiddenAhead} more ${
              queue.hiddenAhead === 1 ? 'patient' : 'patients'
            }  · · ·`}
          </Text>
        ) : null}
        {after.map((r, i) => (
          <Row key={`${r.token}-${i + 2}`} row={r} />
        ))}
      </View>

      {note ? (
        <View style={styles.note}>
          <Bell size={16} color={colors.primary} />
          <Text style={styles.noteText} testID="queue-note">
            {note}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function Row({ row }: { row: LiveQueueRow }) {
  const you = row.who === 'you';
  const chip = CHIP[row.status] ?? CHIP.waiting;
  return (
    <View
      style={[styles.row, you && styles.rowYou]}
      testID={`live-row-${row.token ?? '—'}`}
    >
      <View style={[styles.token, you && styles.tokenYou]}>
        <Text style={[styles.tokenText, you && styles.tokenTextYou]}>
          {row.token ?? '—'}
        </Text>
      </View>
      <Text style={[styles.who, you && styles.whoYou]} numberOfLines={1}>
        {WHO[row.who]}
      </Text>
      <View style={[styles.chip, { backgroundColor: chip.bg }]}>
        <Text style={[styles.chipText, { color: chip.fg }]}>
          {row.statusLabel}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  title: { flexShrink: 1, fontSize: 17, fontWeight: '700', color: colors.navy },
  now: { fontSize: 13, color: colors.muted },
  nowToken: { fontWeight: '800', color: colors.successText },

  list: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  rowYou: {
    borderColor: colors.primary,
    borderWidth: 1.5,
    backgroundColor: colors.selectedSoft,
  },
  token: {
    minWidth: 52,
    borderRadius: 8,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 5,
    alignItems: 'center',
  },
  tokenYou: { backgroundColor: colors.primary },
  tokenText: { fontSize: 14, fontWeight: '800', color: colors.primary },
  tokenTextYou: { color: colors.white },
  who: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.text },
  whoYou: { fontWeight: '700', color: colors.navy },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { fontSize: 12, fontWeight: '700' },
  more: {
    textAlign: 'center',
    fontSize: 13,
    color: colors.muted,
    paddingVertical: 2,
  },

  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noteText: { flex: 1, fontSize: 13, color: colors.chipText },
});
