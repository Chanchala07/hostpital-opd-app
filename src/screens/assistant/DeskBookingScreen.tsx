// Assistant · Book appointment: pick a doctor (and clinic), a day and a free
// slot; then the patient's mobile number and name in a popup (a registered
// number fills in its patient's name, still editable). A registered
// patient (same number + name) is booked straight away; a new one is
// registered with those two details first and sets a password the first time
// they sign in.

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  UserCheck,
  UserPlus,
} from 'lucide-react-native';
import type { DaySlots, SlotDto } from '../../api/booking';
import { ApiError } from '../../api/client';
import {
  getDoctorSlots,
  patientsOnNumber,
  quickBook,
  type NumberPatient,
  type QuickBooked,
} from '../../api/deskBooking';
import { getMyProfile, isPatientMe } from '../../api/profile';
import DatePickerSheet from '../../components/DatePickerSheet';
import {
  Card,
  Field,
  FORM_RADIUS,
  Input,
  chunk,
  formStyles,
} from '../../components/FormControls';
import { SearchBox } from '../../components/ListControls';
import { ErrorView, LoadingView } from '../../components/LoadStates';
import { colors } from '../../theme/colors';
import { userMessage } from '../../utils/errors';
import { formatShortDate, formatSlotTime, isSameDay } from '../../utils/format';
import { mobileError, mobileInput } from '../../utils/phone';
import {
  PERIOD_LABELS,
  isBookable,
  lastBookableDate,
  sessionsLabel,
  slotsByPeriod,
  toIsoDate,
} from '../patient/bookingHelpers';
import {
  dayButtonLabel,
  doctorOptionsOf,
  nextDays,
  patientNameError,
  sameName,
  searchDoctorOptions,
  SLOT_PROBLEMS,
  type DoctorOption,
} from './deskBookingModel';

type Props = {
  onClose: () => void;
  /** After each booking (e.g. refresh the desk). */
  onBooked?: (booked: QuickBooked) => void;
};

/** Show the search box above this many doctors. */
const SEARCH_FROM = 4;
const SLOTS_PER_ROW = 4;

type Load =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready' };

type SlotsLoad =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; day: DaySlots };

const startOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

export default function DeskBookingScreen({ onClose, onBooked }: Props) {
  const insets = useSafeAreaInsets();
  const today = useMemo(startOfToday, []);
  const days = useMemo(() => nextDays(today), [today]);

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [options, setOptions] = useState<DoctorOption[]>([]);
  const [search, setSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [date, setDate] = useState<Date>(today);
  const [calendarDraft, setCalendarDraft] = useState<Date | null>(null);
  const [slots, setSlots] = useState<SlotsLoad>({ status: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  /** The free slot the popup books. */
  const [slot, setSlot] = useState<SlotDto | null>(null);

  const mounted = useRef(true);
  const slotsRequest = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const doctor = useMemo(
    () => options.find(o => o.key === selectedKey) ?? null,
    [options, selectedKey],
  );
  const severalClinics = new Set(options.map(o => o.clinicName)).size > 1;
  const shown = searchDoctorOptions(options, search);

  /** My doctors (and clinics) from my profile. */
  const loadDoctors = useCallback(async () => {
    const me = await getMyProfile();
    if (isPatientMe(me)) {
      throw new Error('Not a staff account');
    }
    const list = doctorOptionsOf(me);
    if (mounted.current) {
      // Same doctors as before: keep the list (and the slots shown) as is.
      setOptions(prev =>
        JSON.stringify(prev) === JSON.stringify(list) ? prev : list,
      );
      setSelectedKey(key =>
        key && list.some(o => o.key === key) ? key : list[0]?.key ?? null,
      );
      setLoad({ status: 'ready' });
    }
  }, []);

  const firstLoad = useCallback(async () => {
    setLoad({ status: 'loading' });
    try {
      await loadDoctors();
    } catch (e) {
      if (mounted.current) {
        setLoad({
          status: 'error',
          message: userMessage(e, 'Could not load your doctors.'),
        });
      }
    }
  }, [loadDoctors]);

  useEffect(() => {
    firstLoad();
  }, [firstLoad]);

  /** The selected doctor's slots on the selected day. */
  const loadSlots = useCallback(
    async (quiet = false) => {
      if (!doctor) {
        return;
      }
      const request = ++slotsRequest.current;
      if (!quiet) {
        setSlots({ status: 'loading' });
      }
      try {
        const day = await getDoctorSlots(
          doctor.doctorId,
          toIsoDate(date),
          doctor.facilityId,
        );
        if (mounted.current && request === slotsRequest.current) {
          setSlots({ status: 'ready', day });
        }
      } catch (e) {
        if (mounted.current && request === slotsRequest.current) {
          setSlots({
            status: 'error',
            message: userMessage(e, 'Could not load the free slots.'),
          });
        }
      }
    },
    [doctor, date],
  );

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await loadDoctors();
    } catch {
      // Keep what's shown; the slots below still refresh.
    }
    await loadSlots(true);
    if (mounted.current) {
      setRefreshing(false);
    }
  };

  /** The phone's calendar, from today up to 90 days ahead. */
  const openCalendar = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: date,
        mode: 'date',
        display: 'calendar',
        minimumDate: today,
        maximumDate: lastBookableDate(today),
        title: 'Pick a date',
        positiveButton: { label: 'Done', textColor: colors.primary },
        negativeButton: { label: 'Cancel', textColor: colors.muted },
        onChange: (event, picked) => {
          if (event.type === 'set' && picked) {
            setDate(picked);
          }
        },
      });
    } else {
      setCalendarDraft(date);
    }
  };

  const booked = (result: QuickBooked, message: string) => {
    setSlot(null);
    Alert.alert(
      'Appointment booked',
      [
        message ||
          `Token ${result.appointment.token?.label ?? '—'} booked for ${
            result.patient.fullName
          }.`,
        doctor ? `${doctor.name} · ${formatShortDate(date)}` : null,
        result.account.needsPassword
          ? 'They set their own password the first time they sign in with this mobile number.'
          : null,
      ]
        .filter(Boolean)
        .join('\n\n'),
    );
    loadSlots(true);
    onBooked?.(result);
  };

  /** Someone else took the slot, or it has passed: show fresh slots. */
  const slotGone = (message: string) => {
    setSlot(null);
    Alert.alert('Pick another slot', message);
    loadSlots();
  };

  const pickedOtherDay = !days.some(d => isSameDay(d, date));

  return (
    <View style={styles.screen}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable
          testID="close-booking"
          onPress={onClose}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ArrowLeft size={22} color={colors.text} />
        </Pressable>
        <View style={formStyles.flex}>
          <Text style={styles.title}>Book appointment</Text>
          <Text style={styles.muted}>
            Pick a doctor, a day and a free slot.
          </Text>
        </View>
      </View>

      {load.status === 'loading' ? (
        <LoadingView label="Loading your doctors…" testID="booking-loading" />
      ) : load.status === 'error' ? (
        <ErrorView
          message={load.message}
          onRetry={firstLoad}
          testID="booking-load-error"
        />
      ) : options.length === 0 ? (
        <View style={styles.empty}>
          <Text testID="no-doctors" style={styles.emptyText}>
            No doctors are assigned to you yet. Ask your clinic admin to assign
            you to a doctor.
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[colors.primary]}
            />
          }
        >
          {/* Doctor (and clinic) */}
          <Card title="Doctor">
            {options.length >= SEARCH_FROM ? (
              <SearchBox
                testID="doctor-search"
                value={search}
                onChangeText={setSearch}
                placeholder={
                  severalClinics
                    ? 'Search doctor, department or clinic'
                    : 'Search doctor or department'
                }
              />
            ) : null}
            {shown.length === 0 ? (
              <Text testID="no-doctor-match" style={styles.muted}>
                {`No doctor matches "${search.trim()}".`}
              </Text>
            ) : (
              shown.map(o => {
                const selected = o.key === selectedKey;
                const meta = [
                  o.department,
                  o.room,
                  severalClinics ? o.clinicName : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <Pressable
                    key={o.key}
                    testID={`doctor-option-${o.key}`}
                    onPress={() => setSelectedKey(o.key)}
                    style={[styles.doctorRow, selected && styles.doctorRowOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <View style={formStyles.flex}>
                      <Text
                        style={[styles.doctorName, selected && styles.textOn]}
                        numberOfLines={1}
                      >
                        {o.name}
                      </Text>
                      {meta ? (
                        <Text style={styles.mutedSmall} numberOfLines={1}>
                          {meta}
                        </Text>
                      ) : null}
                    </View>
                    {selected ? (
                      <Check size={18} color={colors.primary} />
                    ) : null}
                  </Pressable>
                );
              })
            )}
          </Card>

          {/* Day */}
          <Card title="Day">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.dayRow}
            >
              {days.map(d => {
                const selected = isSameDay(d, date);
                return (
                  <Pressable
                    key={toIsoDate(d)}
                    testID={`day-${toIsoDate(d)}`}
                    onPress={() => setDate(d)}
                    style={[styles.dayChip, selected && styles.chipOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <Text
                      style={[styles.chipText, selected && styles.chipTextOn]}
                    >
                      {dayButtonLabel(d, today)}
                    </Text>
                  </Pressable>
                );
              })}
              {pickedOtherDay ? (
                <View
                  testID={`day-${toIsoDate(date)}`}
                  style={[styles.dayChip, styles.chipOn]}
                >
                  <Text style={[styles.chipText, styles.chipTextOn]}>
                    {formatShortDate(date)}
                  </Text>
                </View>
              ) : null}
              <Pressable
                testID="pick-date"
                onPress={openCalendar}
                style={[styles.dayChip, styles.calendarChip]}
                accessibilityRole="button"
                accessibilityLabel="Pick another date"
              >
                <CalendarDays size={16} color={colors.primary} />
                <Text style={styles.calendarText}>Other date</Text>
              </Pressable>
            </ScrollView>
          </Card>

          {/* Free slots */}
          <Card
            title="Free slots"
            subtitle={
              doctor
                ? `${doctor.name} · ${formatShortDate(
                    date,
                  )}. Tap a free slot to book.`
                : undefined
            }
          >
            <SlotsBody
              slots={slots}
              onRetry={() => loadSlots()}
              onPick={setSlot}
            />
          </Card>
        </ScrollView>
      )}

      {slot && doctor ? (
        <PatientSheet
          key={`${doctor.key}-${toIsoDate(date)}-${slot.time}`}
          doctor={doctor}
          date={date}
          slot={slot}
          onClose={() => setSlot(null)}
          onBooked={booked}
          onSlotGone={slotGone}
        />
      ) : null}

      {/* iOS: the calendar in a sheet (Android opens its own dialog). */}
      {Platform.OS !== 'android' ? (
        <DatePickerSheet
          visible={calendarDraft != null}
          value={calendarDraft ?? date}
          onChange={setCalendarDraft}
          onDone={() => {
            if (calendarDraft) {
              setDate(calendarDraft);
            }
            setCalendarDraft(null);
          }}
          onCancel={() => setCalendarDraft(null)}
          title="Pick a date"
          display="inline"
          minimumDate={today}
          maximumDate={lastBookableDate(today)}
          testID="booking-calendar"
        />
      ) : null}
    </View>
  );
}

/** Loading / error / no OPD / the day's slots by part of the day. */
function SlotsBody({
  slots,
  onRetry,
  onPick,
}: {
  slots: SlotsLoad;
  onRetry: () => void;
  onPick: (slot: SlotDto) => void;
}) {
  if (slots.status === 'loading') {
    return (
      <View testID="slots-loading" style={styles.slotsBusy}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (slots.status === 'error') {
    return (
      <View testID="slots-error" style={styles.slotsMessage}>
        <Text style={styles.muted}>{slots.message}</Text>
        <Pressable
          testID="slots-retry"
          onPress={onRetry}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={formStyles.link}>Try again</Text>
        </Pressable>
      </View>
    );
  }
  const { day } = slots;
  if (!day.hasOpd) {
    return (
      <Text testID="no-opd" style={styles.muted}>
        No OPD on this day. Pick another day.
      </Text>
    );
  }
  const groups = slotsByPeriod(day.slots);
  if (groups.length === 0) {
    return (
      <Text testID="no-slots-left" style={styles.muted}>
        No more slots on this day. Pick another day.
      </Text>
    );
  }
  return (
    <View style={styles.slotGroups}>
      {day.sessions.length > 0 ? (
        <Text style={styles.mutedSmall}>
          {`OPD ${sessionsLabel(day.sessions)}`}
        </Text>
      ) : null}
      {groups.map(group => (
        <View key={group.period} style={styles.slotGroup}>
          <Text style={styles.periodTitle}>
            {`${PERIOD_LABELS[group.period]} · ${group.free} free`}
          </Text>
          {chunk(group.slots, SLOTS_PER_ROW).map(row => (
            <View key={row[0].time} style={styles.slotRow}>
              {row.map(s => {
                const free = isBookable(s);
                const label = formatSlotTime(s.time);
                return (
                  <Pressable
                    key={s.time}
                    testID={`slot-${s.time}`}
                    disabled={!free}
                    onPress={() => onPick(s)}
                    style={({ pressed }) => [
                      styles.slot,
                      s.state === 'few' && styles.slotFew,
                      !free && styles.slotFull,
                      pressed && formStyles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={
                      free ? `Book ${label}` : `${label}, full`
                    }
                    accessibilityState={{ disabled: !free }}
                  >
                    <Text
                      style={[
                        styles.slotText,
                        s.state === 'few' && styles.slotTextFew,
                        !free && styles.slotTextFull,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
              {Array.from({ length: SLOTS_PER_ROW - row.length }, (_, i) => (
                <View key={`spacer-${i}`} style={formStyles.flex} />
              ))}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Popup: the patient's mobile number and name, then Book appointment. */
function PatientSheet({
  doctor,
  date,
  slot,
  onClose,
  onBooked,
  onSlotGone,
}: {
  doctor: DoctorOption;
  date: Date;
  slot: SlotDto;
  onClose: () => void;
  onBooked: (result: QuickBooked, message: string) => void;
  onSlotGone: (message: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const [mobile, setMobile] = useState('');
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<{ mobile?: string; name?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [booking, setBooking] = useState(false);
  /** Patients on the typed number, in any clinic (null: not looked up). */
  const [onNumber, setOnNumber] = useState<NumberPatient[] | null>(null);
  const nameRef = useRef<TextInputInstance>(null);
  /**
   * The name as filled in from the number (looked up, or a name chip), not
   * typed: it belongs to that number. null: the name was typed, or is empty.
   */
  const nameFromNumber = useRef<string | null>(null);
  const latestName = useRef(name);
  latestName.current = name;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const fullNumber = /^[6-9]\d{9}$/.test(mobile);

  /** A name from the number; the assistant can still edit it. */
  const fillName = useCallback((fullName: string) => {
    nameFromNumber.current = fullName || null;
    setName(fullName);
    if (fullName) {
      setErrors(e => ({ ...e, name: undefined }));
    }
  }, []);

  // A full number: who is registered on it (a help, so errors are ignored).
  // Its patient's name fills in (the account holder first) unless the
  // assistant has typed one; the chips offer the others on the number.
  useEffect(() => {
    setOnNumber(null);
    if (!fullNumber) {
      return;
    }
    let current = true;
    patientsOnNumber(mobile, doctor.facilityId)
      .then(list => {
        if (!current) {
          return;
        }
        setOnNumber(list);
        const typed = latestName.current;
        if (!typed.trim() || typed === nameFromNumber.current) {
          fillName(list[0]?.fullName ?? '');
        }
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [mobile, fullNumber, doctor.facilityId, fillName]);

  const match =
    name.trim() && onNumber
      ? onNumber.find(p => sameName(p.fullName, name)) ?? null
      : null;
  const looksNew =
    fullNumber && onNumber != null && !match && !patientNameError(name);

  const submit = async () => {
    const next = {
      mobile: mobile
        ? mobileError(mobile)
        : "Enter the patient's mobile number.",
      name: patientNameError(name),
    };
    setErrors(next);
    setSubmitError(null);
    if (next.mobile || next.name) {
      return;
    }
    setBooking(true);
    try {
      const { data, message } = await quickBook({
        facilityId: doctor.facilityId,
        doctorId: doctor.doctorId,
        date: toIsoDate(date),
        slotTime: slot.time,
        phone: mobile,
        fullName: name.trim().replace(/\s+/g, ' '),
      });
      onBooked(data, message);
    } catch (e) {
      if (e instanceof ApiError && SLOT_PROBLEMS.has(e.code)) {
        onSlotGone(e.message);
        return;
      }
      if (mounted.current) {
        setSubmitError(userMessage(e, 'Could not book the appointment.'));
      }
    } finally {
      if (mounted.current) {
        setBooking(false);
      }
    }
  };

  const closeUnlessBooking = () => {
    if (!booking) {
      onClose();
    }
  };

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={closeUnlessBooking}
    >
      {/*
        Edge-to-edge Android doesn't resize the popup for the keyboard, so pad
        on both platforms: the sheet sits just above the keyboard. Too tall
        for the space left, its fields scroll (title and buttons stay).
      */}
      <KeyboardAvoidingView
        testID="patient-sheet-keyboard"
        style={[styles.backdrop, { paddingTop: insets.top + 8 }]}
        behavior="padding"
      >
        <Pressable
          style={formStyles.flex}
          onPress={closeUnlessBooking}
          accessibilityLabel="Close"
        />
        <View
          testID="patient-sheet"
          style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}
        >
          <View>
            <Text style={styles.sheetTitle}>
              {`Book ${formatSlotTime(slot.time)}`}
            </Text>
            <Text style={styles.muted}>
              {[doctor.name, formatShortDate(date), doctor.room]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>

          <ScrollView
            testID="patient-sheet-fields"
            style={styles.sheetFields}
            contentContainerStyle={styles.sheetFieldsContent}
            keyboardShouldPersistTaps="handled"
            bounces={false}
          >
            <Field
              label="Mobile number"
              required
              error={errors.mobile}
              id="mobile"
            >
              <View style={[styles.mobileRow, errors.mobile && styles.invalid]}>
                <Text style={styles.countryCode}>+91</Text>
                <TextInput
                  testID="booking-mobile"
                  style={styles.mobileInput}
                  value={mobile}
                  onChangeText={text => {
                    const next = mobileInput(text);
                    if (
                      next !== mobile &&
                      name &&
                      name === nameFromNumber.current
                    ) {
                      // Filled in from the old number: not this one's patient.
                      fillName('');
                    }
                    setMobile(next);
                    setErrors(e => ({ ...e, mobile: undefined }));
                  }}
                  placeholder="10-digit mobile number"
                  placeholderTextColor={colors.placeholder}
                  keyboardType="number-pad"
                  returnKeyType="next"
                  onSubmitEditing={() => nameRef.current?.focus()}
                  autoFocus
                />
              </View>
            </Field>

            {onNumber && onNumber.length > 0 ? (
              <View testID="registered-on-number" style={styles.matches}>
                <Text style={styles.mutedSmall}>
                  Registered on this number:
                </Text>
                <View style={styles.matchChips}>
                  {onNumber.map(p => {
                    const selected = match?.id === p.id;
                    return (
                      <Pressable
                        key={p.id}
                        testID={`match-${p.patientCode}`}
                        onPress={() => fillName(p.fullName)}
                        style={[styles.matchChip, selected && styles.chipOn]}
                        accessibilityRole="button"
                        accessibilityLabel={`Book for ${p.fullName}`}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            selected && styles.chipTextOn,
                          ]}
                        >
                          {p.fullName}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <Field label="Patient name" required error={errors.name} id="name">
              <Input
                ref={nameRef}
                testID="booking-name"
                value={name}
                onChangeText={text => {
                  setName(text);
                  setErrors(e => ({ ...e, name: undefined }));
                }}
                invalid={!!errors.name}
                placeholder="Full name"
                autoCapitalize="words"
                returnKeyType="done"
                onSubmitEditing={submit}
                maxLength={120}
              />
            </Field>

            {match ? (
              <View testID="patient-registered" style={styles.note}>
                <UserCheck size={16} color={colors.successText} />
                <Text style={[styles.noteText, styles.noteRegistered]}>
                  {`Registered patient · ${match.patientCode}${
                    match.registeredHere ? '' : ' · new to this clinic'
                  }. Booked straight away.`}
                </Text>
              </View>
            ) : looksNew ? (
              <View testID="patient-new" style={styles.note}>
                <UserPlus size={16} color={colors.primary} />
                <Text style={styles.noteText}>
                  New patient: registered with this mobile number and name, then
                  booked. They set a password the first time they sign in.
                </Text>
              </View>
            ) : null}

            {submitError ? (
              <Text testID="booking-error" style={styles.submitError}>
                {submitError}
              </Text>
            ) : null}
          </ScrollView>

          <View style={formStyles.row}>
            <Pressable
              testID="cancel-booking"
              disabled={booking}
              onPress={onClose}
              style={({ pressed }) => [
                styles.secondaryButton,
                (pressed || booking) && formStyles.pressed,
              ]}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
            <Pressable
              testID="confirm-booking"
              disabled={booking}
              onPress={submit}
              style={({ pressed }) => [
                styles.primaryButton,
                (pressed || booking) && formStyles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ disabled: booking, busy: booking }}
            >
              {booking ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.primaryText}>Book appointment</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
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
  title: { fontSize: 21, fontWeight: '700', color: colors.navy },
  muted: { fontSize: 14, color: colors.muted },
  mutedSmall: { fontSize: 12, color: colors.muted },
  content: { padding: 16, gap: 16 },
  empty: { flex: 1, justifyContent: 'center', padding: 24 },
  emptyText: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
    textAlign: 'center',
  },
  doctorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: FORM_RADIUS,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  doctorRowOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  doctorName: { fontSize: 15, fontWeight: '600', color: colors.text },
  textOn: { color: colors.primary },
  dayRow: { gap: 8 },
  dayChip: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  chipText: { fontSize: 14, fontWeight: '500', color: colors.text },
  chipTextOn: { color: colors.white, fontWeight: '700' },
  calendarChip: { borderColor: colors.primaryBorder },
  calendarText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  slotsBusy: { paddingVertical: 24, alignItems: 'center' },
  slotsMessage: { gap: 8 },
  slotGroups: { gap: 16 },
  slotGroup: { gap: 8 },
  periodTitle: { fontSize: 13, fontWeight: '700', color: colors.navy },
  slotRow: { flexDirection: 'row', gap: 8 },
  slot: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotFew: {
    borderColor: colors.warningBorder,
    backgroundColor: colors.warningSoft,
  },
  slotFull: { borderColor: colors.border, backgroundColor: colors.background },
  slotText: { fontSize: 13, fontWeight: '600', color: colors.primary },
  slotTextFew: { color: colors.warningText },
  slotTextFull: {
    color: colors.placeholder,
    textDecorationLine: 'line-through',
  },
  backdrop: { flex: 1, backgroundColor: 'rgba(17, 24, 39, 0.45)' },
  sheet: {
    // Shrinks to the space above the keyboard (its fields then scroll).
    flexShrink: 1,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 20,
    gap: 14,
  },
  sheetFields: { flexGrow: 0, flexShrink: 1 },
  sheetFieldsContent: { gap: 14 },
  sheetTitle: { fontSize: 19, fontWeight: '700', color: colors.navy },
  mobileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderRadius: FORM_RADIUS,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    gap: 10,
  },
  invalid: { borderColor: colors.error },
  countryCode: { fontSize: 15, fontWeight: '600', color: colors.text },
  mobileInput: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 10,
  },
  matches: { gap: 6 },
  matchChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  matchChip: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  noteText: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.primary },
  noteRegistered: { color: colors.successText },
  submitError: { fontSize: 13, color: colors.error },
  secondaryButton: {
    flex: 1,
    height: 52,
    borderRadius: FORM_RADIUS,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: 16, fontWeight: '600', color: colors.text },
  primaryButton: {
    flex: 2,
    height: 52,
    borderRadius: FORM_RADIUS,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontSize: 16, fontWeight: '700', color: colors.white },
});
