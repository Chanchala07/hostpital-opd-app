// iOS: the phone's own date picker in a bottom sheet with Cancel / Done.
// (Android has its own dialog: DateTimePickerAndroid.open.)
// The parent keeps the turned date, so it decides where the picker starts.

import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { colors } from '../theme/colors';

export default function DatePickerSheet({
  visible,
  value,
  onChange,
  onDone,
  onCancel,
  title,
  display,
  minimumDate,
  maximumDate,
  testID,
}: {
  visible: boolean;
  /** The date the picker is turned to. */
  value: Date;
  onChange: (date: Date) => void;
  onDone: () => void;
  onCancel: () => void;
  /** Heading of the sheet. */
  title: string;
  /** "spinner" = day / month / year wheels, "inline" = a month calendar. */
  display: 'spinner' | 'inline';
  minimumDate?: Date;
  maximumDate?: Date;
  /** The sheet's parts are `{testID}-picker / -done / -cancel`. */
  testID: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <Pressable style={styles.backdrop} onPress={onCancel}>
        <Pressable
          style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}
          onPress={() => {}}
        >
          <View style={styles.sheetHeader}>
            <Pressable
              testID={`${testID}-cancel`}
              onPress={onCancel}
              hitSlop={10}
              accessibilityRole="button"
            >
              <Text style={styles.cancel}>Cancel</Text>
            </Pressable>
            <Text style={styles.sheetTitle}>{title}</Text>
            <Pressable
              testID={`${testID}-done`}
              onPress={onDone}
              hitSlop={10}
              accessibilityRole="button"
            >
              <Text style={styles.done}>Done</Text>
            </Pressable>
          </View>
          <DateTimePicker
            testID={`${testID}-picker`}
            value={value}
            mode="date"
            display={display}
            minimumDate={minimumDate}
            maximumDate={maximumDate}
            themeVariant="light"
            textColor={colors.text}
            accentColor={colors.primary}
            onChange={(_event, date) => {
              if (date) {
                onChange(date);
              }
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 8,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sheetTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  cancel: { fontSize: 15, color: colors.muted },
  done: { fontSize: 15, fontWeight: '700', color: colors.primary },
});
