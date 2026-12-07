// A date that is picked, not typed: looks like the form's inputs, and a tap
// opens the phone's own date picker.
//   Android: the system dialog with day / month / year wheels.
//   iOS:     the same wheels in a bottom sheet with Cancel / Done.

import React, { useImperativeHandle, useState } from 'react';
import {
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Calendar } from 'lucide-react-native';
import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';
import { colors } from '../theme/colors';
import { formStyles } from './FormControls';

export type DateFieldHandle = {
  /** Opens the picker (e.g. from the previous field's "next" key). */
  open: () => void;
};

const clamp = (date: Date, min: Date | undefined, max: Date) =>
  min && date < min ? min : date > max ? max : date;

export default function DateField({
  value,
  onChange,
  formatDate,
  placeholder,
  title,
  minimumDate,
  maximumDate,
  initialDate,
  invalid,
  testID,
  accessibilityLabel,
  ref,
}: {
  /** The picked date, or null while nothing is picked. */
  value: Date | null;
  onChange: (date: Date) => void;
  /** How the picked date is shown, e.g. "15/08/1990". */
  formatDate: (date: Date) => string;
  placeholder: string;
  /** Heading of the picker. */
  title: string;
  minimumDate?: Date;
  /** Latest pickable date; default today (no future dates). */
  maximumDate?: Date;
  /** Where the picker starts while nothing is picked; default the latest date. */
  initialDate?: Date;
  invalid?: boolean;
  /** The field; the iOS sheet's parts get `{testID}-picker / -done / -cancel`. */
  testID: string;
  accessibilityLabel: string;
  ref?: React.Ref<DateFieldHandle>;
}) {
  const insets = useSafeAreaInsets();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(() => new Date());

  const open = () => {
    Keyboard.dismiss();
    const latest = maximumDate ?? new Date();
    const start = clamp(value ?? initialDate ?? latest, minimumDate, latest);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: start,
        mode: 'date',
        // Separate day, month and year wheels.
        display: 'spinner',
        minimumDate,
        maximumDate: latest,
        title,
        positiveButton: { label: 'Done', textColor: colors.primary },
        negativeButton: { label: 'Cancel', textColor: colors.muted },
        onChange: (event, date) => {
          if (event.type === 'set' && date) {
            onChange(date);
          }
        },
      });
    } else {
      setDraft(start);
      setSheetOpen(true);
    }
  };

  useImperativeHandle(ref, () => ({ open }));

  const shown = value ? formatDate(value) : null;

  return (
    <>
      <Pressable
        testID={testID}
        onPress={open}
        style={({ pressed }) => [
          formStyles.input,
          styles.field,
          invalid && styles.invalid,
          pressed && styles.pressed,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel}: ${shown ?? 'not chosen'}`}
        accessibilityHint="Opens a date picker"
      >
        <Text
          style={shown ? styles.value : styles.placeholder}
          numberOfLines={1}
        >
          {shown ?? placeholder}
        </Text>
        <Calendar size={18} color={colors.muted} />
      </Pressable>

      {Platform.OS !== 'android' ? (
        <Modal
          visible={sheetOpen}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setSheetOpen(false)}
        >
          <Pressable
            style={styles.backdrop}
            onPress={() => setSheetOpen(false)}
          >
            <Pressable
              style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}
              onPress={() => {}}
            >
              <View style={styles.sheetHeader}>
                <Pressable
                  testID={`${testID}-cancel`}
                  onPress={() => setSheetOpen(false)}
                  hitSlop={10}
                  accessibilityRole="button"
                >
                  <Text style={styles.cancel}>Cancel</Text>
                </Pressable>
                <Text style={styles.sheetTitle}>{title}</Text>
                <Pressable
                  testID={`${testID}-done`}
                  onPress={() => {
                    onChange(draft);
                    setSheetOpen(false);
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                >
                  <Text style={styles.done}>Done</Text>
                </Pressable>
              </View>
              <DateTimePicker
                testID={`${testID}-picker`}
                value={draft}
                mode="date"
                display="spinner"
                minimumDate={minimumDate}
                maximumDate={maximumDate ?? new Date()}
                themeVariant="light"
                textColor={colors.text}
                onChange={(_event, date) => {
                  if (date) {
                    setDraft(date);
                  }
                }}
              />
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  value: { flex: 1, fontSize: 15, color: colors.text },
  placeholder: { flex: 1, fontSize: 15, color: colors.placeholder },
  invalid: { borderColor: colors.error },
  pressed: { opacity: 0.8 },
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
