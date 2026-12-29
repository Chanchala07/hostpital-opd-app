import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Award,
  // Find by problem (disease) is turned off for now: uncomment to bring it back.
  // Baby,
  // Bone,
  Building2,
  CalendarCheck,
  CalendarDays,
  ChevronRight,
  // Ear,
  LocateFixed,
  MapPin,
  SearchX,
  // Sparkles,
  // Stethoscope,
  // Thermometer,
  // Venus,
  X,
  // type LucideIcon,
} from 'lucide-react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import {
  bookAppointment,
  getDoctors,
  getFacilities,
  getSlots,
  type DaySlots,
  type Facility,
  type PortalDoctor,
  type SlotDto,
} from '../../api/booking';
import { ApiError } from '../../api/client';
import {
  getMyProfile,
  isPatientMe,
  type PatientProfileDto,
} from '../../api/profile';
import Avatar from '../../components/Avatar';
import DatePickerSheet from '../../components/DatePickerSheet';
import { SelectField } from '../../components/FormControls';
import { SearchBox, SegmentedTabs } from '../../components/ListControls';
import SelectSheet from '../../components/SelectSheet';
import type { RootStackParamList } from '../../navigation/types';
import { avatarPalette, colors } from '../../theme/colors';
import {
  dateParts,
  formatShortDate,
  formatSlotTime,
  isSameDay,
  monthName,
} from '../../utils/format';
import { userMessage } from '../../utils/errors';
import { selfProfile } from '../common/profileDetails';
import {
  PROBLEM_SUGGESTIONS,
  buildReason,
  byDoctor,
  dayCaption,
  departmentIdOf,
  departmentsOf,
  experienceShown,
  findDoctors,
  freeSlots,
  HEALTH_PROBLEMS,
  isBookable,
  keepDayIndex,
  keepSlot,
  lastBookableDate,
  nextOpdDates,
  periodOf,
  PERIOD_LABELS,
  sessionsLabel,
  SLOTS_COLLAPSED,
  slotsByPeriod,
  toIsoDate,
  visitTypeFor,
  type ClinicDoctors,
  type DayPeriod,
  type DoctorMatch,
  type DoctorResult,
  type HealthProblem,
} from './bookingHelpers';
import {
  findMe,
  hasLocationPermission,
  LocationError,
  locationSupported,
  openAppSettings,
  openLocationSettings,
  type CurrentPlace,
  type LocationProblem,
} from '../../utils/location';
import {
  addressLine,
  distanceLabel,
  findNear,
  NEAR_KM,
  type NearMe,
} from './places';

type Props = NativeStackScreenProps<RootStackParamList, 'BookAppointment'>;

type Load<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T };

/** "Near me": finding where I am, why it can't, or the clinics near. */
type NearState =
  | null
  | { status: 'loading' }
  | { status: 'error'; problem: LocationProblem; message: string }
  | { status: 'ready'; data: NearMe };

type DayEntry = {
  date: Date;
  slots: DaySlots;
  /** Picked from the calendar (shown in the last tile). */
  picked?: boolean;
};

/** Slots per row: 4 keeps a long OPD day short. */
const SLOTS_PER_ROW = 4;

/** Slot problems that mean "pick again": reload that day's slots. */
const STALE_SLOT_CODES = ['SLOT_FULL', 'SLOT_PAST', 'SLOT_INVALID'];

/**
 * Patient booking, live from the API:
 * my profiles + clinics → the clinic's doctors (grouped by department)
 * → free slots on the doctor's next OPD days → POST /me/appointments.
 */
export default function BookAppointmentScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const [today] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  });

  const [account, setAccount] = useState<
    Load<{ profiles: PatientProfileDto[]; facilities: Facility[] }>
  >({ status: 'loading' });
  const [patientId, setPatientId] = useState<number | null>(null);
  const [facilityId, setFacilityId] = useState<number | null>(null);
  /** The clinic dropdown's list is open. */
  const [clinicPickerOpen, setClinicPickerOpen] = useState(false);
  const [doctors, setDoctors] = useState<Load<PortalDoctor[]> | null>(null);
  const [departmentId, setDepartmentId] = useState<number | null>(null);
  const [doctorId, setDoctorId] = useState<number | null>(null);
  const [days, setDays] = useState<Load<DayEntry[]> | null>(null);
  const [dateIndex, setDateIndex] = useState<number | null>(null);
  /** iOS: the calendar sheet is open, turned to this date. */
  const [calendarDraft, setCalendarDraft] = useState<Date | null>(null);
  /** Loading the slots of a date picked from the calendar. */
  const [picking, setPicking] = useState(false);
  /** Why a picked date can't be booked (no OPD, full, couldn't load). */
  const [dateNote, setDateNote] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [problemText, setProblemText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Pull to refresh is running. */
  const [refreshing, setRefreshing] = useState(false);
  /** Pull to refresh failed: the last loaded options stay on screen. */
  const [refreshError, setRefreshError] = useState<string | null>(null);
  /** The search box: doctor or clinic name, or a problem ("skin"). */
  const [query, setQuery] = useState('');
  /** A problem picked under the search box: its doctors are listed. */
  const [problemId, setProblemId] = useState<string | null>(null);
  /** "Near me": the doctors near where the phone is, nearest first. */
  const [near, setNear] = useState<NearState>(null);
  /** Where I am, when known (its name is on the "Near me" chip). */
  const [here, setHere] = useState<CurrentPlace | null>(null);
  /** Counts "Near me" taps, so a slow answer after ✕ is ignored. */
  const nearRun = useRef(0);
  /** Every clinic's doctors, loaded when a search starts. */
  const [directory, setDirectory] = useState<Load<ClinicDoctors[]> | null>(
    null,
  );
  /** Counts directory loads, so an older one doesn't overwrite a newer one. */
  const directoryRun = useRef(0);
  const scrollRef = useRef<ScrollViewInstance>(null);

  // The latest choice, so a slow answer for an earlier choice is ignored.
  const latest = useRef<{ facilityId: number | null; doctorId: number | null }>(
    { facilityId: null, doctorId: null },
  );

  /** Loads free slots on the doctor's next OPD days; picks the first free one. */
  const chooseDoctor = useCallback(
    async (doctor: PortalDoctor, fid: number) => {
      latest.current.doctorId = doctor.id;
      setDoctorId(doctor.id);
      setDateIndex(null);
      setSlot(null);
      setError(null);
      setDateNote(null);
      const dates = nextOpdDates(doctor.schedule, today);
      if (dates.length === 0) {
        setDays({ status: 'ready', data: [] });
        return;
      }
      setDays({ status: 'loading' });
      try {
        const results = await Promise.all(
          dates.map(d => getSlots(doctor.id, fid, toIsoDate(d))),
        );
        if (latest.current.doctorId !== doctor.id) {
          return;
        }
        const data = dates.map((date, i) => ({ date, slots: results[i] }));
        setDays({ status: 'ready', data });
        const first = data.findIndex(d => freeSlots(d.slots).length > 0);
        if (first >= 0) {
          setDateIndex(first);
          setSlot(freeSlots(data[first].slots)[0].time);
        }
      } catch (e) {
        if (latest.current.doctorId === doctor.id) {
          setDays({
            status: 'error',
            message: userMessage(e, 'Could not load free slots.'),
          });
        }
      }
    },
    [today],
  );

  /**
   * Shows a clinic's doctors and selects the first department's first doctor,
   * or the doctor picked from the search (`doctorPick`) with their department.
   */
  const showDoctors = useCallback(
    async (list: PortalDoctor[], fid: number, doctorPick?: number) => {
      setDoctors({ status: 'ready', data: list });
      const picked = list.find(d => d.id === doctorPick);
      const department = picked
        ? departmentIdOf(picked)
        : departmentsOf(list)[0]?.id ?? null;
      setDepartmentId(department);
      const first = picked ?? list.find(d => departmentIdOf(d) === department);
      if (first) {
        await chooseDoctor(first, fid);
      }
    },
    [chooseDoctor],
  );

  /** Loads a clinic's doctors and selects the first department's first doctor. */
  const loadDoctors = useCallback(
    async (fid: number) => {
      latest.current = { facilityId: fid, doctorId: null };
      setFacilityId(fid);
      setDoctors({ status: 'loading' });
      setDoctorId(null);
      setDays(null);
      setDateIndex(null);
      setSlot(null);
      try {
        const list = await getDoctors(fid);
        if (latest.current.facilityId !== fid) {
          return;
        }
        await showDoctors(list, fid);
      } catch (e) {
        if (latest.current.facilityId === fid) {
          setDoctors({
            status: 'error',
            message: userMessage(e, 'Could not load doctors.'),
          });
        }
      }
    },
    [showDoctors],
  );

  /** My patient profiles (who the booking is for) and the clinics. */
  const loadAccount = useCallback(async () => {
    setAccount({ status: 'loading' });
    try {
      const [me, clinics] = await Promise.all([
        getMyProfile(),
        getFacilities(),
      ]);
      if (!isPatientMe(me)) {
        throw new ApiError(
          'Only patient accounts can book appointments here.',
          403,
          'NOT_PATIENT',
        );
      }
      setAccount({
        status: 'ready',
        data: { profiles: me.profiles, facilities: clinics },
      });
      setDirectory(null); // the next search loads these clinics' doctors
      setPatientId(selfProfile(me)?.id ?? null);
      if (me.profiles.length > 0 && clinics.length > 0) {
        await loadDoctors(clinics[0].id);
      }
    } catch (e) {
      setAccount({
        status: 'error',
        message: userMessage(e, 'Could not load booking options.'),
      });
    }
  }, [loadDoctors]);

  useEffect(() => {
    loadAccount();
  }, [loadAccount]);

  /** Every clinic's doctors, for the search (read only, same API as above). */
  const loadDirectory = useCallback(async (facilities: Facility[]) => {
    const run = ++directoryRun.current;
    setDirectory({ status: 'loading' });
    try {
      const lists = await Promise.all(facilities.map(f => getDoctors(f.id)));
      if (run === directoryRun.current) {
        setDirectory({
          status: 'ready',
          data: facilities.map((facility, i) => ({
            facility,
            doctors: lists[i],
          })),
        });
      }
    } catch (e) {
      if (run === directoryRun.current) {
        setDirectory({
          status: 'error',
          message: userMessage(e, 'Could not search doctors.'),
        });
      }
    }
  }, []);

  const problem = HEALTH_PROBLEMS.find(p => p.id === problemId) ?? null;
  const allClinics =
    account.status === 'ready' ? account.data.facilities : null;
  /** Results show instead of the form: something typed, or a chip picked. */
  const searching = query.trim().length > 0 || problem != null || near != null;

  // Location already allowed and on: name the place on the chip ("Near IT
  // Park"), without asking anything. The list shows only after a tap.
  useEffect(() => {
    let alive = true;
    (async () => {
      if (locationSupported() && (await hasLocationPermission())) {
        const place = await findMe(false).catch(() => null);
        if (alive && place) {
          setHere(current => current ?? place);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (searching && directory == null && allClinics) {
      loadDirectory(allClinics);
    }
  }, [searching, directory, allClinics, loadDirectory]);

  /**
   * A doctor from the search: their clinic and department are chosen and
   * their free slots load, as if picked from the lists below.
   */
  const pickFromSearch = ({
    facility: clinic,
    doctor: picked,
  }: DoctorMatch) => {
    setQuery('');
    setProblemId(null);
    nearRun.current++;
    setNear(null);
    Keyboard.dismiss();
    setError(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    const shown =
      clinic.id === facilityId && doctors?.status === 'ready'
        ? doctors.data.find(d => d.id === picked.id)
        : undefined;
    if (shown) {
      // This clinic is already open: same as tapping the doctor's card.
      setDepartmentId(departmentIdOf(shown));
      if (shown.id !== doctorId) {
        chooseDoctor(shown, clinic.id);
      }
      return;
    }
    const list =
      directory?.status === 'ready'
        ? directory.data.find(c => c.facility.id === clinic.id)?.doctors
        : undefined;
    latest.current = { facilityId: clinic.id, doctorId: null };
    setFacilityId(clinic.id);
    setDoctorId(null);
    setDays(null);
    setDateIndex(null);
    setSlot(null);
    showDoctors(list ?? [picked], clinic.id, picked.id);
  };

  // Find by problem (disease) is turned off for now: uncomment to bring it back.
  // /** A problem chip: lists the doctors who treat it (again: back to the form). */
  // const selectProblem = (id: string | null) => {
  //   setProblemId(id);
  //   Keyboard.dismiss();
  //   scrollRef.current?.scrollTo({ y: 0, animated: false });
  // };

  /**
   * "Near me": asks for location if needed, finds where the phone is and
   * lists the doctors of the clinics near it, nearest first.
   */
  const showNearMe = async () => {
    const run = ++nearRun.current;
    setNear({ status: 'loading' });
    Keyboard.dismiss();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    try {
      const place = await findMe(true);
      if (run !== nearRun.current) {
        return;
      }
      setHere(place);
      const data = await findNear(place, allClinics ?? []);
      if (run === nearRun.current) {
        setNear({ status: 'ready', data });
      }
    } catch (e) {
      if (run === nearRun.current) {
        const code = e instanceof LocationError ? e.code : 'FAILED';
        setNear({
          status: 'error',
          problem: code,
          message:
            e instanceof LocationError
              ? e.message
              : new LocationError('FAILED').message,
        });
      }
    }
  };

  /** ✕ on "Near me": back to the form (or the search). */
  const clearNearMe = () => {
    nearRun.current++;
    setNear(null);
  };

  // Derived selection
  const doctorList = doctors?.status === 'ready' ? doctors.data : [];
  const departments = departmentsOf(doctorList);
  const departmentDoctors = doctorList.filter(
    d => departmentIdOf(d) === departmentId,
  );
  const doctor = doctorList.find(d => d.id === doctorId) ?? null;
  const dayList = days?.status === 'ready' ? days.data : [];
  const day = dateIndex != null ? dayList[dateIndex] ?? null : null;
  const reason = buildReason(tags, problemText);
  const canConfirm =
    !!(doctor && day && slot && patientId != null && facilityId != null) &&
    !submitting;

  /** "Today 15", "Fri 16"; another month adds it: "Mon 11 Jan". */
  const dateLabel = (d: Date) => {
    const { weekday, day: dayNumber, month } = dateParts(d);
    const thisMonth =
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear();
    return `${isSameDay(d, today) ? 'Today' : weekday} ${dayNumber}${
      thisMonth ? '' : ` ${month}`
    }`;
  };

  const selectDepartment = (id: number) => {
    setDepartmentId(id);
    setError(null);
    const first = doctorList.find(d => departmentIdOf(d) === id);
    if (first && facilityId != null) {
      chooseDoctor(first, facilityId);
    } else {
      latest.current.doctorId = null;
      setDoctorId(null);
      setDays(null);
      setDateIndex(null);
      setSlot(null);
    }
  };
  const selectDate = (index: number) => {
    setDateIndex(index);
    setSlot(freeSlots(dayList[index].slots)[0]?.time ?? null);
    setDateNote(null);
  };

  /**
   * A date from the calendar. One of the tiles: selects it. Another date: its
   * slots load into the last tile. A day without OPD or free slots isn't
   * selected; a note says why.
   */
  const pickDate = async (picked: Date) => {
    if (!doctor || facilityId == null || days?.status !== 'ready') {
      return;
    }
    const date = new Date(
      picked.getFullYear(),
      picked.getMonth(),
      picked.getDate(),
    );
    const noFreeSlots = `No free slots left on ${formatShortDate(
      date,
    )}. Please pick another date.`;
    setDateNote(null);
    const shown = days.data.findIndex(
      d => !d.picked && isSameDay(d.date, date),
    );
    if (shown >= 0) {
      if (freeSlots(days.data[shown].slots).length > 0) {
        selectDate(shown);
      } else {
        setDateNote(noFreeSlots);
      }
      return;
    }
    setPicking(true);
    try {
      const slots = await getSlots(doctor.id, facilityId, toIsoDate(date));
      if (latest.current.doctorId !== doctor.id) {
        return; // another doctor was picked meanwhile
      }
      if (!slots.hasOpd) {
        setDateNote(
          `${doctor.fullName} has no OPD on ${formatShortDate(date)}.${
            doctor.opdDaysLabel ? ` OPD days: ${doctor.opdDaysLabel}.` : ''
          }`,
        );
        return;
      }
      if (freeSlots(slots).length === 0) {
        setDateNote(noFreeSlots);
        return;
      }
      const data = [
        ...days.data.filter(d => !d.picked),
        { date, slots, picked: true },
      ];
      setDays({ status: 'ready', data });
      setDateIndex(data.length - 1);
      setSlot(freeSlots(slots)[0].time);
      setError(null);
    } catch (e) {
      if (latest.current.doctorId === doctor.id) {
        setDateNote(userMessage(e, 'Could not load free slots.'));
      }
    } finally {
      setPicking(false);
    }
  };

  /** The phone's calendar, from today up to BOOK_AHEAD_DAYS ahead. */
  const openCalendar = () => {
    const start = dayList.find(d => d.picked)?.date ?? day?.date ?? today;
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: start,
        mode: 'date',
        display: 'calendar',
        minimumDate: today,
        maximumDate: lastBookableDate(today),
        title: 'Pick a date',
        positiveButton: { label: 'Done', textColor: colors.primary },
        negativeButton: { label: 'Cancel', textColor: colors.muted },
        onChange: (event, date) => {
          if (event.type === 'set' && date) {
            pickDate(date);
          }
        },
      });
    } else {
      setCalendarDraft(start);
    }
  };
  const toggleTag = (tag: string) => {
    setTags(t => (t.includes(tag) ? t.filter(x => x !== tag) : [...t, tag]));
    setError(null);
  };

  /** Fresh slots for one day (e.g. after someone else took the slot). */
  const reloadDay = async (index: number) => {
    if (!doctor || facilityId == null || days?.status !== 'ready') {
      return;
    }
    const entry = days.data[index];
    try {
      const fresh = await getSlots(
        doctor.id,
        facilityId,
        toIsoDate(entry.date),
      );
      if (latest.current.doctorId !== doctor.id) {
        return;
      }
      setDays(prev =>
        prev?.status === 'ready'
          ? {
              status: 'ready',
              data: prev.data.map((d, i) =>
                i === index ? { ...d, slots: fresh } : d,
              ),
            }
          : prev,
      );
      setSlot(current => keepSlot(fresh, current));
    } catch {
      // Keep the old slots; the error message already says what happened.
    }
  };

  /**
   * Pull to refresh: fresh profiles, clinics, doctors and slots, keeping the
   * patient's picks (clinic, doctor, date, time) while they're still there.
   * If it fails, what's on screen stays, with a note above it.
   */
  const refresh = async () => {
    if (account.status === 'loading' || refreshing) {
      return;
    }
    if (account.status === 'error') {
      await loadAccount(); // nothing to keep: same as "Try again"
      return;
    }
    setRefreshing(true);
    setRefreshError(null);
    const fid = facilityId;
    const did = doctorId;
    const pickedDate = day?.slots.date ?? null;
    const pickedSlot = slot;
    const fromCalendar = dayList.find(d => d.picked)?.date ?? null;
    try {
      const [me, clinics] = await Promise.all([
        getMyProfile(),
        getFacilities(),
      ]);
      if (!isPatientMe(me)) {
        await loadAccount(); // says why booking isn't possible
        return;
      }
      setAccount({
        status: 'ready',
        data: { profiles: me.profiles, facilities: clinics },
      });
      setDirectory(null); // a search under way reloads with fresh doctors
      setPatientId(id =>
        me.profiles.some(p => p.id === id) ? id : selfProfile(me)?.id ?? null,
      );
      if (me.profiles.length === 0 || clinics.length === 0) {
        return;
      }
      if (fid == null || !clinics.some(c => c.id === fid)) {
        await loadDoctors(clinics[0].id); // the clinic is gone
        return;
      }

      const list = await getDoctors(fid);
      if (latest.current.facilityId !== fid) {
        return; // another clinic was picked meanwhile
      }
      const same = list.find(d => d.id === did);
      if (!same) {
        // The doctor is gone (or none was chosen yet): start from the first.
        latest.current.doctorId = null;
        setDoctorId(null);
        setDays(null);
        setDateIndex(null);
        setSlot(null);
        await showDoctors(list, fid);
        return;
      }
      setDoctors({ status: 'ready', data: list });
      setDepartmentId(departmentIdOf(same));

      const next = nextOpdDates(same.schedule, today);
      // A date picked from the calendar stays in the last tile.
      const extra =
        fromCalendar && !next.some(d => isSameDay(d, fromCalendar))
          ? fromCalendar
          : null;
      const dates = extra ? [...next, extra] : next;
      const fresh = await Promise.all(
        dates.map(d => getSlots(same.id, fid, toIsoDate(d))),
      );
      if (latest.current.doctorId !== same.id) {
        return; // another doctor was picked meanwhile
      }
      setDays({
        status: 'ready',
        data: dates.map((date, i) => ({
          date,
          slots: fresh[i],
          picked: extra != null && i === next.length,
        })),
      });
      const index = keepDayIndex(fresh, pickedDate);
      setDateIndex(index);
      setSlot(
        index == null
          ? null
          : keepSlot(
              fresh[index],
              fresh[index].date === pickedDate ? pickedSlot : null,
            ),
      );
    } catch (e) {
      setRefreshError(userMessage(e, "Couldn't refresh. Please try again."));
    } finally {
      setRefreshing(false);
    }
  };

  const confirm = async () => {
    if (
      !canConfirm ||
      !doctor ||
      !day ||
      !slot ||
      patientId == null ||
      facilityId == null
    ) {
      return;
    }
    if (reason.length < 2) {
      setError('Tell us briefly what the problem is.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const booked = await bookAppointment({
        patientId,
        facilityId,
        doctorId: doctor.id,
        date: toIsoDate(day.date),
        slotTime: slot,
        visitType: visitTypeFor(tags),
        reason,
        symptoms: tags,
      });
      const when = `${booked.doctor.fullName} · ${dateLabel(
        day.date,
      )} · ${formatSlotTime(booked.slotTime)}`;
      // The server decides: a token now (confirmed) or later (pending).
      Alert.alert(
        booked.token ? 'Booking confirmed' : 'Booking requested',
        booked.token
          ? `${when}\nYour token: ${booked.token.label}\n\nWhen you reach the clinic, tap "I've arrived" in My token, or check in at the OPD desk.`
          : `${when}\n\nThe clinic will confirm your booking and give you a token number.`,
        [{ text: 'OK', onPress: () => navigation.goBack() }],
      );
    } catch (e) {
      setError(userMessage(e, 'Booking failed. Please try again.'));
      if (
        e instanceof ApiError &&
        STALE_SLOT_CODES.includes(e.code) &&
        dateIndex != null
      ) {
        reloadDay(dateIndex);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const ready = account.status === 'ready' ? account.data : null;
  const facility = ready?.facilities.find(f => f.id === facilityId) ?? null;
  const canBook =
    !!ready && ready.profiles.length > 0 && ready.facilities.length > 0;

  return (
    <View style={styles.screen}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={styles.headerRow}>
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
            <Text style={styles.title}>Book appointment</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {facility ? `${facility.name} · OPD visit` : 'OPD visit'}
            </Text>
          </View>
        </View>
        {/* Search: any doctor, at any clinic; or by location and problem */}
        {canBook ? (
          <>
            <SearchBox
              testID="booking-search"
              value={query}
              onChangeText={setQuery}
              placeholder="Search doctor, clinic or area"
              rollingWords={['doctor', 'clinic', 'area']}
            />
            <FilterChips
              nearMe={
                locationSupported()
                  ? {
                      here: here?.name ?? null,
                      on: near != null,
                      loading: near?.status === 'loading',
                      onPress: showNearMe,
                      onClear: clearNearMe,
                    }
                  : null
              }
              // Find by problem (disease) is turned off for now: uncomment to bring it back.
              // problemId={problemId}
              // onSelectProblem={selectProblem}
            />
          </>
        ) : null}
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        // Edge-to-edge Android doesn't resize for the keyboard: pad instead.
        behavior="padding"
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
        >
          {refreshError ? (
            <Text testID="refresh-error" style={styles.refreshError}>
              {refreshError}
            </Text>
          ) : null}
          {account.status === 'loading' ? (
            <Busy testID="account-loading" />
          ) : account.status === 'error' ? (
            <Problem
              testID="account-error"
              message={account.message}
              onRetry={loadAccount}
            />
          ) : !canBook ? (
            <Text testID="cannot-book" style={styles.mutedText}>
              {ready?.profiles.length === 0
                ? 'Your account has no patient profile yet. Please add your details before booking.'
                : 'No clinics are taking bookings right now.'}
            </Text>
          ) : near?.status === 'loading' ? (
            <View testID="near-loading" style={styles.busy}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.nearLoadingText}>
                Finding doctors near you…
              </Text>
            </View>
          ) : near?.status === 'error' ? (
            <NearProblem
              problem={near.problem}
              message={near.message}
              onRetry={showNearMe}
            />
          ) : searching ? (
            <SearchResults
              query={query}
              problem={problem}
              near={near?.status === 'ready' ? near.data : null}
              directory={directory}
              selected={{ facilityId, doctorId }}
              onPick={pickFromSearch}
              onRetry={() => allClinics && loadDirectory(allClinics)}
            />
          ) : (
            <>
              {/* Who for / which clinic: only when there is a choice */}
              {ready.profiles.length > 1 ? (
                <ChipSection
                  label="Booking for"
                  testIDPrefix="patient"
                  options={ready.profiles.map(p => ({
                    id: p.id,
                    label: p.fullName,
                  }))}
                  value={patientId}
                  onSelect={setPatientId}
                />
              ) : null}
              {ready.facilities.length > 1 ? (
                <View style={styles.chipSection}>
                  <Text style={styles.sectionLabel}>Clinic</Text>
                  <SelectField
                    testID="facility-select"
                    value={facility?.name ?? null}
                    placeholder="Select a clinic"
                    onPress={() => setClinicPickerOpen(true)}
                    accessibilityLabel="Clinic"
                  />
                </View>
              ) : null}

              {doctors?.status === 'loading' ? (
                <Busy testID="doctors-loading" />
              ) : doctors?.status === 'error' ? (
                <Problem
                  testID="doctors-error"
                  message={doctors.message}
                  onRetry={() => facilityId != null && loadDoctors(facilityId)}
                />
              ) : doctorList.length === 0 ? (
                <Text style={styles.mutedText}>
                  No doctors are taking bookings at this clinic yet.
                </Text>
              ) : (
                <>
                  {/* Department */}
                  <ChipSection
                    label="Department"
                    testIDPrefix="dept"
                    options={departments.map(d => ({
                      id: d.id,
                      label: d.name,
                    }))}
                    value={departmentId}
                    onSelect={selectDepartment}
                    dark
                  />

                  {/* Doctor */}
                  <Text style={[styles.sectionLabel, styles.sectionGap]}>
                    Doctor
                  </Text>
                  {departmentDoctors.map((d, i) => (
                    <DoctorCard
                      key={d.id}
                      doctor={d}
                      palette={avatarPalette[i % avatarPalette.length]}
                      selected={d.id === doctorId}
                      onPress={() =>
                        facilityId != null && chooseDoctor(d, facilityId)
                      }
                    />
                  ))}

                  {doctor ? (
                    <>
                      {/* Date */}
                      <Text style={[styles.sectionLabel, styles.sectionGap]}>
                        {`Date · ${monthName(day?.date ?? today)}`}
                      </Text>
                      {days?.status === 'loading' ? (
                        <Busy testID="slots-loading" />
                      ) : days?.status === 'error' ? (
                        <Problem
                          testID="slots-error"
                          message={days.message}
                          onRetry={() =>
                            facilityId != null &&
                            chooseDoctor(doctor, facilityId)
                          }
                        />
                      ) : dayList.length === 0 ? (
                        <Text style={styles.mutedText}>
                          This doctor has no OPD days in the next 3 weeks.
                        </Text>
                      ) : (
                        <View style={styles.dateRow}>
                          {dayList.map((d, i) => {
                            if (d.picked) {
                              return null; // shown in the calendar tile
                            }
                            const selected = i === dateIndex;
                            const closed = freeSlots(d.slots).length === 0;
                            const { weekday, day: dayNumber } = dateParts(
                              d.date,
                            );
                            return (
                              <Pressable
                                key={d.slots.date}
                                testID={`date-${i}`}
                                disabled={closed}
                                onPress={() => selectDate(i)}
                                style={[
                                  styles.dateTile,
                                  selected && styles.dateTileSelected,
                                  closed && styles.disabled,
                                ]}
                                accessibilityRole="button"
                                accessibilityState={{
                                  selected,
                                  disabled: closed,
                                }}
                              >
                                <Text
                                  style={[
                                    styles.dateTop,
                                    selected && styles.onBlue,
                                  ]}
                                >
                                  {isSameDay(d.date, today) ? 'Today' : weekday}
                                </Text>
                                <Text
                                  style={[
                                    styles.dateDay,
                                    selected && styles.onBlue,
                                  ]}
                                >
                                  {dayNumber}
                                </Text>
                                <Text
                                  style={[
                                    styles.dateLeft,
                                    selected && styles.onBlue,
                                  ]}
                                >
                                  {dayCaption(d.slots)}
                                </Text>
                              </Pressable>
                            );
                          })}
                          <CalendarTile
                            entry={dayList.find(d => d.picked) ?? null}
                            selected={day?.picked === true}
                            busy={picking}
                            onPress={openCalendar}
                          />
                        </View>
                      )}
                      {dateNote ? (
                        <Text testID="date-note" style={styles.dateNote}>
                          {dateNote}
                        </Text>
                      ) : null}

                      {/* Time slot */}
                      {day ? (
                        <>
                          <View style={[styles.rowBetween, styles.sectionGap]}>
                            <Text style={styles.sectionLabel}>Time slot</Text>
                            <Text style={styles.mutedSmall}>
                              {sessionsLabel(day.slots.sessions)}
                            </Text>
                          </View>
                          <SlotPicker
                            // A new day / doctor starts on its own tab.
                            key={`${doctor?.id}-${day.slots.date}`}
                            slots={day.slots.slots}
                            selected={slot}
                            onSelect={time => {
                              setSlot(time);
                              setError(null);
                            }}
                          />
                        </>
                      ) : null}
                    </>
                  ) : null}
                </>
              )}

              {/* Problem */}
              <Text style={[styles.sectionLabel, styles.sectionGap]}>
                {"What's the problem?"}
              </Text>
              <TextInput
                testID="problem-input"
                style={styles.problemInput}
                value={problemText}
                onChangeText={text => {
                  setProblemText(text);
                  setError(null);
                }}
                placeholder="e.g. Fever and body ache since 2 days"
                placeholderTextColor={colors.placeholder}
                multiline
                maxLength={200}
                textAlignVertical="top"
              />
              <View style={styles.tagRow}>
                {PROBLEM_SUGGESTIONS.map(tag => {
                  const selected = tags.includes(tag);
                  return (
                    <Pressable
                      key={tag}
                      testID={`tag-${tag}`}
                      onPress={() => toggleTag(tag)}
                      style={[styles.tag, selected && styles.tagSelected]}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                    >
                      <Text
                        style={[
                          styles.tagText,
                          selected && styles.tagTextSelected,
                        ]}
                      >
                        {tag}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Booking summary */}
              {doctor && day && slot ? (
                <View testID="booking-card" style={styles.previewCard}>
                  <View style={styles.previewHeader}>
                    <CalendarCheck size={16} color={colors.primary} />
                    <Text style={styles.previewTitle}>Your booking</Text>
                  </View>
                  <View style={styles.previewBody}>
                    <View style={styles.previewStats}>
                      <PreviewStat label="Date" value={dateLabel(day.date)} />
                      <PreviewStat
                        label="Time"
                        value={formatSlotTime(slot, false)}
                      />
                      <PreviewStat
                        label="Fee"
                        value={
                          doctor.consultationFee == null
                            ? '—'
                            : `₹${doctor.consultationFee}`
                        }
                      />
                    </View>
                    <Text style={styles.previewNote}>
                      Your token number is shown once the booking is confirmed.
                      When you reach the clinic, tap &quot;I've arrived&quot; in
                      My token, or check in at the OPD desk.
                    </Text>
                  </View>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>

        {/* Summary + confirm (out of the way while searching) */}
        {canBook && !searching ? (
          <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
            <View style={styles.rowBetween}>
              <Text
                testID="booking-summary"
                style={styles.summary}
                numberOfLines={1}
              >
                {doctor && day && slot
                  ? `${doctor.fullName} · ${dateLabel(
                      day.date,
                    )} · ${formatSlotTime(slot)}`
                  : 'Choose a doctor, date and time'}
              </Text>
              {doctor?.consultationFee != null ? (
                <Text style={styles.fee}>{`₹${doctor.consultationFee}`}</Text>
              ) : null}
            </View>
            {error ? (
              <Text testID="booking-error" style={styles.error}>
                {error}
              </Text>
            ) : null}
            <Pressable
              testID="confirm-booking"
              disabled={!canConfirm}
              onPress={confirm}
              style={({ pressed }) => [
                styles.confirmButton,
                (pressed || submitting) && styles.pressed,
                !canConfirm && !submitting && styles.disabled,
              ]}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canConfirm, busy: submitting }}
            >
              {submitting ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.confirmText}>Confirm booking</Text>
              )}
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      {/* Clinic dropdown: pick one, its doctors load. */}
      <SelectSheet
        visible={clinicPickerOpen}
        title="Choose a clinic"
        options={(ready?.facilities ?? []).map(f => ({
          value: f.id,
          label: f.name,
          hint: [f.address, f.city].filter(Boolean).join(', ') || undefined,
        }))}
        value={facilityId}
        onPick={id => {
          setClinicPickerOpen(false);
          if (id !== facilityId) {
            loadDoctors(id);
          }
        }}
        onClose={() => setClinicPickerOpen(false)}
        testIDPrefix="facility"
      />

      {/* iOS: the calendar in a sheet (Android opens its own dialog). */}
      {Platform.OS !== 'android' ? (
        <DatePickerSheet
          visible={calendarDraft != null}
          value={calendarDraft ?? today}
          onChange={setCalendarDraft}
          onDone={() => {
            setCalendarDraft(null);
            if (calendarDraft) {
              pickDate(calendarDraft);
            }
          }}
          onCancel={() => setCalendarDraft(null)}
          title="Pick a date"
          display="inline"
          minimumDate={today}
          maximumDate={lastBookableDate(today)}
          testID="date-calendar"
        />
      ) : null}
    </View>
  );
}

/**
 * The last date tile: opens the calendar for any other date (up to
 * BOOK_AHEAD_DAYS ahead), then shows the date picked there.
 */
function CalendarTile({
  entry,
  selected,
  busy,
  onPress,
}: {
  entry: DayEntry | null;
  selected: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const parts = entry ? dateParts(entry.date) : null;
  return (
    <Pressable
      testID="date-pick"
      onPress={onPress}
      disabled={busy}
      style={[styles.dateTile, selected && styles.dateTileSelected]}
      accessibilityRole="button"
      accessibilityLabel={
        entry
          ? `${formatShortDate(
              entry.date,
            )}, from the calendar. Pick another date`
          : 'Pick another date'
      }
      accessibilityState={{ selected, busy }}
    >
      <Text style={[styles.dateTop, selected && styles.onBlue]}>
        {parts ? parts.weekday : 'More'}
      </Text>
      {busy ? (
        <View style={styles.dateMiddle}>
          <ActivityIndicator
            testID="date-pick-loading"
            size="small"
            color={colors.primary}
          />
        </View>
      ) : parts ? (
        <Text style={[styles.dateDay, selected && styles.onBlue]}>
          {parts.day}
        </Text>
      ) : (
        <View style={styles.dateMiddle}>
          <CalendarDays size={22} color={colors.primary} />
        </View>
      )}
      <Text style={[styles.dateLeft, selected && styles.onBlue]}>
        {parts ? parts.month : 'dates'}
      </Text>
    </Pressable>
  );
}

function Busy({ testID }: { testID: string }) {
  return (
    <View testID={testID} style={styles.busy}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

function Problem({
  testID,
  message,
  onRetry,
}: {
  testID: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <View testID={testID} style={styles.problemBox}>
      <Text style={styles.problemText}>{message}</Text>
      <Pressable
        testID={`${testID}-retry`}
        onPress={onRetry}
        style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

/**
 * Why "Near me" can't list doctors, with what fixes it: turn Location on,
 * allow it (again, or in the app's settings), or try again.
 */
function NearProblem({
  problem,
  message,
  onRetry,
}: {
  problem: LocationProblem;
  message: string;
  onRetry: () => void;
}) {
  const fix =
    problem === 'LOCATION_OFF'
      ? { label: 'Turn on location', onPress: openLocationSettings }
      : problem === 'PERMISSION_BLOCKED'
      ? { label: 'Open settings', onPress: openAppSettings }
      : null;
  const retryLabel =
    problem === 'PERMISSION_DENIED' ? 'Allow location' : 'Try again';
  return (
    <View testID="near-error" style={styles.problemBox}>
      <MapPin size={28} color={colors.placeholder} />
      <Text style={styles.problemText}>{message}</Text>
      {fix ? (
        <Pressable
          testID="near-fix"
          onPress={fix.onPress}
          style={({ pressed }) => [
            styles.retryButton,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
        >
          <Text style={styles.retryText}>{fix.label}</Text>
        </Pressable>
      ) : null}
      {problem === 'UNAVAILABLE' ? null : (
        <Pressable
          testID="near-retry"
          onPress={onRetry}
          hitSlop={8}
          style={({ pressed }) => [
            fix ? styles.nearRetryLink : styles.retryButton,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
        >
          <Text style={fix ? styles.nearRetryText : styles.retryText}>
            {fix ? 'Done? Try again' : retryLabel}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function ChipSection({
  label,
  testIDPrefix,
  options,
  value,
  onSelect,
  dark,
}: {
  label: string;
  testIDPrefix: string;
  options: { id: number; label: string }[];
  value: number | null;
  onSelect: (id: number) => void;
  /** Navy selected chip (departments); otherwise blue outline. */
  dark?: boolean;
}) {
  return (
    <View style={styles.chipSection}>
      <Text style={styles.sectionLabel}>{label}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.departmentRow}
        style={styles.bleed}
      >
        {options.map(option => {
          const selected = option.id === value;
          return (
            <Pressable
              key={option.id}
              testID={`${testIDPrefix}-${option.id}`}
              onPress={() => onSelect(option.id)}
              style={[
                styles.departmentChip,
                selected &&
                  (dark ? styles.departmentChipSelected : styles.tagSelected),
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text
                style={[
                  styles.departmentText,
                  selected &&
                    (dark
                      ? styles.departmentTextSelected
                      : styles.tagTextSelected),
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

// Find by problem (disease) is turned off for now: uncomment to bring it back.
// /** A problem chip's icon. */
// const PROBLEM_ICONS: Record<string, LucideIcon> = {
//   fever: Thermometer,
//   skin: Sparkles,
//   bones: Bone,
//   ent: Ear,
//   child: Baby,
//   women: Venus,
// };

/**
 * Under the search box: "Near me" (where the phone is), then the problems.
 * Picking one lists the doctors near / who treat it, both together narrow
 * it down; ✕ (or the problem again) takes it off.
 * (The problem chips are turned off for now: see "Find by problem".)
 */
function FilterChips({
  nearMe,
}: {
  /** null where this phone can't find its location (iOS for now). */
  nearMe: {
    /** Where I am, if known: "IT Park". */
    here: string | null;
    on: boolean;
    loading: boolean;
    onPress: () => void;
    onClear: () => void;
  } | null;
  // Find by problem (turned off): these two, and in the list above.
  // problemId: string | null;
  // onSelectProblem: (id: string | null) => void;
}) {
  if (!nearMe) {
    return null; // nothing to show (with the problem chips back: show them)
  }
  const label = nearMe.loading
    ? 'Finding you…'
    : nearMe.here
    ? `Near ${nearMe.here}`
    : 'Near me';
  return (
    <ScrollView
      testID="filter-chips"
      horizontal
      showsHorizontalScrollIndicator={false}
      // A tap while typing picks the chip (doesn't just close the keyboard).
      keyboardShouldPersistTaps="handled"
      style={styles.bleed}
      contentContainerStyle={styles.problemRow}
    >
      <View
        style={[styles.problemChip, nearMe.on && styles.problemChipSelected]}
      >
        <Pressable
          testID="near-me"
          onPress={nearMe.onPress}
          disabled={nearMe.loading}
          hitSlop={{ top: 8, bottom: 8, left: 8 }}
          style={({ pressed }) => [
            styles.locationButton,
            pressed && styles.pressed,
          ]}
          accessibilityRole="button"
          accessibilityState={{ selected: nearMe.on, busy: nearMe.loading }}
          accessibilityHint="Lists the doctors near where you are"
        >
          {nearMe.loading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <LocateFixed size={15} color={colors.primary} />
          )}
          <Text
            style={[
              styles.problemChipText,
              styles.locationText,
              nearMe.on && styles.problemChipTextSelected,
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </Pressable>
        {nearMe.on ? (
          <Pressable
            testID="clear-near"
            onPress={nearMe.onClear}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Show all doctors again"
          >
            <X size={14} color={colors.primary} />
          </Pressable>
        ) : null}
      </View>
      {/* Find by problem (disease) is turned off for now: uncomment to bring it back.
      {HEALTH_PROBLEMS.map(p => {
        const selected = p.id === problemId;
        const Icon = PROBLEM_ICONS[p.id] ?? Stethoscope;
        return (
          <Pressable
            key={p.id}
            testID={`problem-${p.id}`}
            onPress={() => onSelectProblem(selected ? null : p.id)}
            style={({ pressed }) => [
              styles.problemChip,
              selected && styles.problemChipSelected,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityHint={
              selected
                ? 'Closes the list'
                : `Lists the doctors for ${p.label.toLowerCase()}`
            }
          >
            <Icon size={15} color={colors.primary} />
            <Text
              style={[
                styles.problemChipText,
                selected && styles.problemChipTextSelected,
              ]}
            >
              {p.label}
            </Text>
            {selected ? <X size={14} color={colors.primary} /> : null}
          </Pressable>
        );
      })}
      */}
    </ScrollView>
  );
}

/**
 * What the search found: doctors by name, then the doctors of clinics by
 * that name, then the doctors for a problem it names. With a problem or
 * "Near me" picked, only the doctors who treat it / are near, nearest first.
 * Tapping one picks that doctor at that clinic.
 */
function SearchResults({
  query,
  problem,
  near,
  directory,
  selected,
  onPick,
  onRetry,
}: {
  query: string;
  /** The problem chip picked, if any. */
  problem: HealthProblem | null;
  /** "Near me": the clinics near, nearest first, with their distances. */
  near: NearMe | null;
  directory: Load<ClinicDoctors[]> | null;
  /** The doctor chosen below, marked in the results. */
  selected: { facilityId: number | null; doctorId: number | null };
  onPick: (match: DoctorMatch) => void;
  onRetry: () => void;
}) {
  if (directory == null || directory.status === 'loading') {
    return <Busy testID="search-loading" />;
  }
  if (directory.status === 'error') {
    return (
      <Problem
        testID="search-error"
        message={directory.message}
        onRetry={onRetry}
      />
    );
  }
  const matches = findDoctors(
    directory.data,
    query,
    problem,
    near?.facilityIds ?? null,
  );
  const typed = query.trim();
  /** " for hair & skin near IT Park", or nothing. */
  const filters = [
    problem ? ` for ${problem.label.toLowerCase()}` : '',
    near ? ` near ${near.place.name}` : '',
  ].join('');
  if (matches.length === 0) {
    return (
      <View testID="search-empty" style={styles.searchEmpty}>
        <SearchX size={32} color={colors.placeholder} />
        <Text style={styles.searchEmptyTitle}>
          {!filters
            ? `No doctor or clinic matches “${typed}”`
            : typed
            ? `No doctor matches “${typed}”${filters}`
            : `No doctors${filters} yet`}
        </Text>
        <Text style={styles.searchEmptyText}>
          {!filters
            ? 'Check the spelling, or try part of the name.'
            : near
            ? [
                near.nearestKm != null && !typed && !problem
                  ? `No clinic within ${NEAR_KM} km: the nearest is about ${distanceLabel(
                      near.nearestKm,
                    )} away.`
                  : '',
                'Search by doctor or clinic name, or tap ✕ to see all doctors.',
              ]
                .filter(Boolean)
                .join(' ')
            : 'Try another problem, or search by doctor or clinic name.'}
        </Text>
      </View>
    );
  }
  // One card per doctor, their clinics under it.
  const results = byDoctor(matches);
  const count = `${results.length} ${
    results.length === 1 ? 'doctor' : 'doctors'
  }`;
  return (
    <View testID="search-results">
      <Text style={styles.sectionLabel} testID="search-count">
        {filters
          ? `${count}${filters}`
          : // A search: "4 results found"
            `${results.length} ${
              results.length === 1 ? 'result' : 'results'
            } found`}
      </Text>
      {results.map((r, i) => (
        <DoctorResultCard
          key={r.doctor.id}
          result={r}
          near={near}
          palette={avatarPalette[i % avatarPalette.length]}
          selected={selected}
          onPick={onPick}
        />
      ))}
    </View>
  );
}

/**
 * A doctor found by the search, and under them the clinics where they see
 * patients: tapping a clinic opens it to book with this doctor.
 */
function DoctorResultCard({
  result: { doctor: d, clinics },
  near,
  palette,
  selected,
  onPick,
}: {
  result: DoctorResult;
  near: NearMe | null;
  palette: { bg: string; fg: string };
  /** The doctor chosen below, marked at their clinic. */
  selected: { facilityId: number | null; doctorId: number | null };
  onPick: (match: DoctorMatch) => void;
}) {
  return (
    <View testID={`found-doctor-${d.id}`} style={styles.resultCard}>
      <View style={styles.resultHead}>
        <Avatar
          name={d.fullName}
          size={44}
          background={palette.bg}
          color={palette.fg}
          photo={d.photoPath}
        />
        <View style={styles.flex}>
          <DoctorAbout doctor={d} />
        </View>
      </View>
      <Text style={styles.resultClinicsLabel}>
        {clinics.length === 1
          ? 'Book at'
          : `Book at one of ${clinics.length} clinics`}
      </Text>
      {clinics.map(m => {
        const on =
          m.facility.id === selected.facilityId && d.id === selected.doctorId;
        const away =
          near && m.facility.id in near.km
            ? `${distanceLabel(near.km[m.facility.id])} away`
            : null;
        const address = [away, addressLine(m.facility)]
          .filter(Boolean)
          .join(' · ');
        return (
          <Pressable
            key={m.facility.id}
            testID={`result-${m.facility.id}-${d.id}`}
            onPress={() => onPick(m)}
            style={({ pressed }) => [
              styles.resultClinic,
              on && styles.resultClinicOn,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityHint={`Book ${d.fullName} at ${m.facility.name}`}
          >
            <View style={styles.flex}>
              <View style={styles.clinicName}>
                <Building2 size={14} color={colors.primary} />
                <Text style={styles.clinicText} numberOfLines={1}>
                  {m.facility.name}
                </Text>
              </View>
              {address ? (
                <View style={styles.clinicLine}>
                  <MapPin size={13} color={colors.muted} />
                  <Text style={styles.addressText} numberOfLines={1}>
                    {address}
                  </Text>
                </View>
              ) : null}
              {/* Days and today's status at this clinic. */}
              <Availability doctor={m.doctor} />
            </View>
            <ChevronRight size={20} color={colors.placeholder} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** A doctor in the clinic's list: tap to choose. */
function DoctorCard({
  doctor: d,
  palette,
  selected,
  onPress,
}: {
  doctor: PortalDoctor;
  palette: { bg: string; fg: string };
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={`doctor-${d.id}`}
      onPress={onPress}
      style={[styles.doctorCard, selected && styles.doctorCardSelected]}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
    >
      <Avatar
        name={d.fullName}
        size={44}
        background={palette.bg}
        color={palette.fg}
        photo={d.photoPath}
      />
      <View style={styles.flex}>
        <DoctorAbout doctor={d} />
        <Availability doctor={d} />
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected ? <View style={styles.radioDot} /> : null}
      </View>
    </Pressable>
  );
}

/** Name, qualification · specialty, and years of experience (wrap it in a View). */
function DoctorAbout({ doctor: d }: { doctor: PortalDoctor }) {
  const details = [d.qualification, d.specialization || d.departmentName]
    .filter(Boolean)
    .join(' · ');
  const experience = experienceShown(d.experienceYears);
  return (
    <>
      <Text style={styles.doctorName}>{d.fullName}</Text>
      {details ? (
        <Text style={styles.mutedSmall} numberOfLines={1}>
          {details}
        </Text>
      ) : null}
      {experience ? (
        <View style={styles.experienceLine}>
          <Award size={13} color={colors.muted} />
          <Text
            style={styles.experienceText}
            numberOfLines={1}
            testID={`experience-${d.id}`}
          >
            {experience}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/** "Mon–Sat · In OPD": green, orange when late or on a break, grey when off. */
function Availability({ doctor: d }: { doctor: PortalDoctor }) {
  const status = d.availability.status;
  return (
    <Text
      style={[
        styles.availability,
        status === 'off' && styles.availabilityClosed,
        (status === 'late' || status === 'on_break') && styles.availabilityWarn,
      ]}
    >
      {[d.opdDaysLabel, d.availability.label].filter(Boolean).join(' · ')}
    </Text>
  );
}

/**
 * The day's time slots, kept short: past ones hidden, one part of the day at
 * a time (Morning / Afternoon / Evening tabs), 3 rows until "Show all".
 */
function SlotPicker({
  slots,
  selected,
  onSelect,
}: {
  slots: SlotDto[];
  selected: string | null;
  onSelect: (time: string) => void;
}) {
  const groups = slotsByPeriod(slots);

  // First shown: the part of the day with the selected slot, else the first
  // one with a free slot.
  const selectedPeriod = selected ? periodOf(selected) : null;
  const startPeriod =
    groups.find(g => g.period === selectedPeriod)?.period ??
    groups.find(g => g.free > 0)?.period ??
    groups[0]?.period;
  const [period, setPeriod] = useState<DayPeriod | null>(null);
  // Starts open if the selected slot is further down; then it's the user's.
  const [showAll, setShowAll] = useState(
    () =>
      (groups
        .find(g => g.period === startPeriod)
        ?.slots.findIndex(s => s.time === selected) ?? -1) >= SLOTS_COLLAPSED,
  );
  const active =
    groups.find(g => g.period === (period ?? startPeriod)) ?? groups[0];

  if (!active) {
    return (
      <Text testID="no-slots-left" style={styles.mutedText}>
        No more slots on this day.
      </Text>
    );
  }

  const longList = active.slots.length > SLOTS_COLLAPSED;
  const shown =
    showAll || !longList
      ? active.slots
      : active.slots.slice(0, SLOTS_COLLAPSED);

  return (
    <View style={styles.slotPicker}>
      {groups.length > 1 ? (
        <SegmentedTabs
          testIDPrefix="period"
          options={groups.map(g => ({
            key: g.period,
            label: `${PERIOD_LABELS[g.period]} · ${g.free}`,
          }))}
          value={active.period}
          onChange={key => {
            setPeriod(key);
            setShowAll(false);
          }}
        />
      ) : null}
      <SlotGrid slots={shown} selected={selected} onSelect={onSelect} />
      {longList ? (
        <Pressable
          testID="slots-toggle"
          onPress={() => setShowAll(v => !v)}
          hitSlop={8}
          style={styles.slotsToggle}
          accessibilityRole="button"
        >
          <Text style={styles.slotsToggleText}>
            {showAll ? 'Show fewer' : `Show all ${active.slots.length} slots`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function SlotGrid({
  slots,
  selected,
  onSelect,
}: {
  slots: SlotDto[];
  selected: string | null;
  onSelect: (time: string) => void;
}) {
  const rows: SlotDto[][] = [];
  for (let i = 0; i < slots.length; i += SLOTS_PER_ROW) {
    rows.push(slots.slice(i, i + SLOTS_PER_ROW));
  }
  return (
    <View style={styles.slotGrid}>
      {rows.map(row => (
        <View key={row[0].time} style={styles.slotRow}>
          {row.map(s => {
            const available = isBookable(s);
            const isSelected = s.time === selected;
            const label = formatSlotTime(s.time);
            return (
              <Pressable
                key={s.time}
                testID={`slot-${s.time}`}
                disabled={!available}
                onPress={() => onSelect(s.time)}
                style={[
                  styles.slot,
                  !available && styles.slotUnavailable,
                  isSelected && styles.slotSelected,
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  available ? label : `${label}, not available`
                }
                accessibilityState={{
                  selected: isSelected,
                  disabled: !available,
                }}
              >
                <Text
                  style={[
                    styles.slotText,
                    !available && styles.slotTextUnavailable,
                    isSelected && styles.slotTextSelected,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
          {Array.from({ length: SLOTS_PER_ROW - row.length }, (_, i) => (
            <View key={`spacer-${i}`} style={styles.flex} />
          ))}
        </View>
      ))}
    </View>
  );
}

function PreviewStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.previewStat}>
      <Text style={styles.previewLabel}>{label}</Text>
      <Text style={styles.previewValue}>{value}</Text>
    </View>
  );
}

const RADIUS = 14;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.45 },
  onBlue: { color: colors.white },

  // Header
  header: {
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },

  // Find by location and problem
  problemRow: { paddingHorizontal: 16, gap: 8 },
  problemChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  problemChipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  problemChipText: { fontSize: 13, fontWeight: '500', color: colors.text },
  problemChipTextSelected: { color: colors.primary, fontWeight: '700' },
  locationButton: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  locationText: { maxWidth: 180 },
  title: { fontSize: 20, fontWeight: '700', color: colors.navy },
  subtitle: { marginTop: 1, fontSize: 13, color: colors.muted },

  // Search results
  clinicLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  experienceLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  experienceText: { flexShrink: 1, fontSize: 13, color: colors.muted },
  clinicText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  addressText: { flexShrink: 1, fontSize: 13, color: colors.muted },
  searchEmpty: { alignItems: 'center', gap: 8, paddingVertical: 32 },
  searchEmptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  searchEmptyText: { fontSize: 14, color: colors.muted, textAlign: 'center' },

  content: { padding: 16, paddingBottom: 24 },
  sectionLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.navy,
    marginBottom: 10,
  },
  sectionGap: { marginTop: 22 },
  mutedText: { fontSize: 14, color: colors.muted },
  mutedSmall: { fontSize: 13, color: colors.muted },
  refreshError: {
    marginBottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.alertSoft,
    color: colors.alertText,
    fontSize: 13,
  },

  // Loading / errors
  busy: { paddingVertical: 24, alignItems: 'center' },
  nearLoadingText: { marginTop: 10, fontSize: 14, color: colors.muted },
  nearRetryLink: { paddingVertical: 4 },
  nearRetryText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  problemBox: {
    alignItems: 'center',
    gap: 12,
    padding: 16,
    borderRadius: RADIUS,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  problemText: { fontSize: 14, color: colors.text, textAlign: 'center' },
  retryButton: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: { fontSize: 14, fontWeight: '700', color: colors.white },

  // Chips (booking for, clinic, department)
  chipSection: { marginBottom: 22 },
  bleed: { marginHorizontal: -16 },
  departmentRow: { paddingHorizontal: 16, gap: 8 },
  departmentChip: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  departmentChipSelected: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  departmentText: { fontSize: 14, fontWeight: '500', color: colors.text },
  departmentTextSelected: { color: colors.white, fontWeight: '700' },

  // Doctor
  doctorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    marginBottom: 10,
    borderRadius: RADIUS,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  doctorCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.selectedSoft,
  },
  // A search result: the doctor, then their clinics to tap.
  resultCard: {
    padding: 14,
    marginBottom: 12,
    borderRadius: RADIUS,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  resultHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  resultClinicsLabel: {
    marginTop: 12,
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
  },
  resultClinic: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  resultClinicOn: {
    borderColor: colors.primary,
    backgroundColor: colors.selectedSoft,
  },
  clinicName: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  doctorName: { fontSize: 16, fontWeight: '700', color: colors.text },
  availability: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '600',
    color: colors.successText,
  },
  availabilityClosed: { color: colors.muted },
  availabilityWarn: { color: colors.warningText },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.primary },
  radioDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.primary,
  },

  // Date
  dateRow: { flexDirection: 'row', gap: 8 },
  dateTile: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  dateTileSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dateTop: { fontSize: 12, color: colors.muted },
  dateDay: { fontSize: 20, fontWeight: '800', color: colors.text },
  dateLeft: { fontSize: 11, color: colors.muted },
  /** The calendar tile's icon / spinner: as tall as a day number. */
  dateMiddle: { height: 27, justifyContent: 'center' },
  dateNote: { marginTop: 8, fontSize: 13, color: colors.warningText },

  // Slots
  slotPicker: { gap: 12 },
  slotGrid: { gap: 8 },
  slotRow: { flexDirection: 'row', gap: 8 },
  slot: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotUnavailable: {
    backgroundColor: colors.slotDisabled,
    borderColor: colors.slotDisabled,
  },
  slotSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  slotText: { fontSize: 13, fontWeight: '500', color: colors.text },
  slotsToggle: { alignSelf: 'center', paddingVertical: 4 },
  slotsToggleText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  slotTextUnavailable: {
    color: colors.placeholder,
    textDecorationLine: 'line-through',
  },
  slotTextSelected: { color: colors.white, fontWeight: '700' },

  // Problem
  problemInput: {
    minHeight: 76,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 15,
    color: colors.text,
  },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  tag: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tagSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  tagText: { fontSize: 13, color: colors.text },
  tagTextSelected: { color: colors.primary, fontWeight: '600' },

  // Booking summary card
  previewCard: {
    marginTop: 22,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.primarySoft,
  },
  previewTitle: { fontSize: 14, fontWeight: '600', color: colors.primary },
  previewBody: { padding: 16 },
  previewStats: { flexDirection: 'row' },
  previewStat: { flex: 1, alignItems: 'center' },
  previewLabel: { fontSize: 12, color: colors.muted },
  previewValue: {
    marginTop: 2,
    fontSize: 22,
    fontWeight: '800',
    color: colors.navy,
  },
  previewNote: { marginTop: 14, fontSize: 12, color: colors.muted },

  // Footer
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  summary: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  fee: { fontSize: 15, fontWeight: '700', color: colors.text },
  error: { fontSize: 13, color: colors.error },
  confirmButton: {
    height: 54,
    borderRadius: RADIUS,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: { fontSize: 16, fontWeight: '700', color: colors.white },
});
