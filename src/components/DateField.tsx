// A date that can be typed or picked: a text field (e.g. DD/MM/YYYY) with a
// calendar button on the right that opens the phone's own date picker.
//   Android: the system dialog with day / month / year wheels.
//   iOS:     the same wheels in a bottom sheet with Cancel / Done.
// A picked date is written into the field as text, so typing and picking
// both end up in the same value.

import React, { useImperativeHandle, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';
import { Calendar } from 'lucide-react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { colors } from '../theme/colors';
import DatePickerSheet from './DatePickerSheet';
import { formStyles } from './FormControls';

export type DateFieldHandle = {
  /** Opens the picker. */
  open: () => void;
  /** Puts the cursor in the field (e.g. from the previous field's "next" key). */
  focus: () => void;
};

const clamp = (date: Date, min: Date | undefined, max: Date) =>
  min && date < min ? min : date > max ? max : date;

export default function DateField({
  value,
  onChangeText,
  toDate,
  formatDate,
  placeholder,
  title,
  minimumDate,
  maximumDate,
  initialDate,
  invalid,
  testID,
  accessibilityLabel,
  onFocus,
  onBlur,
  ref,
}: {
  /** The field's text, as typed or picked, e.g. "15/08/1990". */
  value: string;
  /** Typed text (the parent formats it), or a picked date as text. */
  onChangeText: (text: string) => void;
  /** The text as a date once it is a whole valid date, else null. */
  toDate: (text: string) => Date | null;
  /** How a picked date is written into the field, e.g. "15/08/1990". */
  formatDate: (date: Date) => string;
  placeholder: string;
  /** Heading of the picker. */
  title: string;
  minimumDate?: Date;
  /** Latest pickable date; default today (no future dates). */
  maximumDate?: Date;
  /** Where the picker starts while no date is entered; default the latest. */
  initialDate?: Date;
  invalid?: boolean;
  /**
   * The text field. The calendar button is `{testID}-calendar`; the iOS
   * sheet's parts are `{testID}-picker / -done / -cancel`.
   */
  testID: string;
  accessibilityLabel: string;
  onFocus?: TextInputProps['onFocus'];
  onBlur?: TextInputProps['onBlur'];
  ref?: React.Ref<DateFieldHandle>;
}) {
  const inputRef = useRef<TextInputInstance>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(() => new Date());

  const pick = (date: Date) => onChangeText(formatDate(date));

  const open = () => {
    Keyboard.dismiss();
    const latest = maximumDate ?? new Date();
    const start = clamp(
      toDate(value) ?? initialDate ?? latest,
      minimumDate,
      latest,
    );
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
            pick(date);
          }
        },
      });
    } else {
      setDraft(start);
      setSheetOpen(true);
    }
  };

  useImperativeHandle(ref, () => ({
    open,
    focus: () => inputRef.current?.focus(),
  }));

  return (
    <>
      <View style={[formStyles.input, styles.field, invalid && styles.invalid]}>
        <TextInput
          ref={inputRef}
          testID={testID}
          style={styles.text}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          // Digits only: the parent adds the slashes.
          keyboardType="number-pad"
          maxLength={10}
          returnKeyType="done"
          onFocus={onFocus}
          onBlur={onBlur}
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={`Type it as ${placeholder}, or use the calendar`}
        />
        <Pressable
          testID={`${testID}-calendar`}
          onPress={open}
          hitSlop={10}
          style={({ pressed }) => [styles.calendar, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`${accessibilityLabel}: pick from calendar`}
        >
          <Calendar size={20} color={colors.primary} />
        </Pressable>
      </View>

      {Platform.OS !== 'android' ? (
        <DatePickerSheet
          visible={sheetOpen}
          value={draft}
          onChange={setDraft}
          onDone={() => {
            pick(draft);
            setSheetOpen(false);
          }}
          onCancel={() => setSheetOpen(false)}
          title={title}
          display="spinner"
          minimumDate={minimumDate}
          maximumDate={maximumDate ?? new Date()}
          testID={testID}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    // The text field and the button bring their own padding.
    paddingVertical: 0,
    paddingRight: 4,
  },
  text: {
    flex: 1,
    minHeight: 46,
    paddingVertical: 0,
    fontSize: 15,
    color: colors.text,
  },
  calendar: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  invalid: { borderColor: colors.error },
  pressed: { opacity: 0.6, backgroundColor: colors.primarySoft },
});
