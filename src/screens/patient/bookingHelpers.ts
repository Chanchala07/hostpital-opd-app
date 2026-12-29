// Pure helpers for the booking screen (easy to test on their own).

import type {
  DaySlots,
  Facility,
  PortalDoctor,
  SlotDto,
  VisitType,
} from '../../api/booking';
import type { OpdSessionDto } from '../../api/profile';
import { experienceLabel } from '../../utils/experience';
import { formatSlotTime } from '../../utils/format';

/** Quick picks under "What's the problem?" (also sent as symptoms). */
export const PROBLEM_SUGGESTIONS = [
  'Fever',
  'Cough & cold',
  'Follow-up',
  'Stomach pain',
];

/** How many OPD days to offer, and how far ahead to look for them. */
export const DAYS_SHOWN = 5;
const LOOK_AHEAD_DAYS = 21;

/** How far ahead another date can be picked from the calendar. */
export const BOOK_AHEAD_DAYS = 90;

/** The last date the calendar offers: today + BOOK_AHEAD_DAYS. */
export const lastBookableDate = (today: Date) =>
  new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + BOOK_AHEAD_DAYS,
  );

/** Local date → "YYYY-MM-DD" (the API's date format). */
export function toIsoDate(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
}

/** The doctor's next OPD days (from their weekly schedule), from today. */
export function nextOpdDates(
  schedule: OpdSessionDto[],
  today: Date,
  count = DAYS_SHOWN,
): Date[] {
  const weekdays = new Set(schedule.map(s => s.weekday));
  const dates: Date[] = [];
  for (let i = 0; i < LOOK_AHEAD_DAYS && dates.length < count; i++) {
    const day = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + i,
    );
    if (weekdays.has(day.getDay())) {
      dates.push(day);
    }
  }
  return dates;
}

export type Department = { id: number; name: string };

/** Departments that have doctors, in the doctors' order. */
export function departmentsOf(doctors: PortalDoctor[]): Department[] {
  const seen = new Map<number, string>();
  doctors.forEach(d => {
    const id = d.departmentId ?? 0;
    if (!seen.has(id)) {
      seen.set(id, d.departmentName ?? 'Other');
    }
  });
  return [...seen].map(([id, name]) => ({ id, name }));
}

export const departmentIdOf = (doctor: PortalDoctor) =>
  doctor.departmentId ?? 0;

export const isBookable = (slot: SlotDto) =>
  slot.state === 'open' || slot.state === 'few';

export const freeSlots = (day: DaySlots | null) =>
  day ? day.slots.filter(isBookable) : [];

/** After fresh slots: the same time while it's still free, else the first free. */
export function keepSlot(day: DaySlots, current: string | null): string | null {
  return day.slots.some(s => s.time === current && isBookable(s))
    ? current
    : freeSlots(day)[0]?.time ?? null;
}

/** After fresh slots: the same date while it has free slots, else the first that has. */
export function keepDayIndex(days: DaySlots[], date: string | null) {
  const same = days.findIndex(d => d.date === date && freeSlots(d).length > 0);
  const index = same >= 0 ? same : days.findIndex(d => freeSlots(d).length > 0);
  return index >= 0 ? index : null;
}

export type DayPeriod = 'morning' | 'afternoon' | 'evening';

export const PERIOD_LABELS: Record<DayPeriod, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

/** "HH:mm" → morning (before 12), afternoon (before 5 PM) or evening. */
export function periodOf(time: string): DayPeriod {
  const hour = Number(time.slice(0, 2));
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
}

export type SlotGroup = {
  period: DayPeriod;
  slots: SlotDto[];
  /** How many of them can still be booked. */
  free: number;
};

/**
 * The day's slots still to come (past ones dropped: they can't be booked),
 * grouped by part of the day, in order; empty parts left out.
 */
export function slotsByPeriod(slots: SlotDto[]): SlotGroup[] {
  const upcoming = slots.filter(s => s.state !== 'past');
  return (['morning', 'afternoon', 'evening'] as const)
    .map(period => {
      const list = upcoming.filter(s => periodOf(s.time) === period);
      return { period, slots: list, free: list.filter(isBookable).length };
    })
    .filter(group => group.slots.length > 0);
}

/** Slots shown before "Show all" (3 rows of 4). */
export const SLOTS_COLLAPSED = 12;

/** Date tile caption: "3 left", "Full", or "Closed" (OPD over / no OPD). */
export function dayCaption(day: DaySlots): string {
  const free = freeSlots(day).length;
  if (free > 0) {
    return `${free} left`;
  }
  const bookedOut = day.slots.some(s => s.state === 'full');
  return bookedOut ? 'Full' : 'Closed';
}

/** "09:00 AM – 01:00 PM" (several sessions joined with ", "). */
export const sessionsLabel = (sessions: OpdSessionDto[]) =>
  sessions
    .map(s => `${formatSlotTime(s.startTime)} – ${formatSlotTime(s.endTime)}`)
    .join(', ');

/** Tags + typed text → the booking's reason, e.g. "Fever — since 2 days". */
export function buildReason(tags: string[], text: string): string {
  return [tags.join(', '), text.trim()].filter(Boolean).join(' — ');
}

export const visitTypeFor = (tags: string[]): VisitType =>
  tags.includes('Follow-up') ? 'follow_up' : 'new';

/**
 * A doctor's experience on their card: "12 years experience",
 * "1 year experience", "Under 1 year experience" (0); null when not given.
 */
export const experienceShown = (years: number | null | undefined) =>
  years == null
    ? null
    : years === 0
    ? 'Under 1 year experience'
    : `${experienceLabel(years)} experience`;

/** A clinic and its doctors (the search looks through every clinic). */
export type ClinicDoctors = { facility: Facility; doctors: PortalDoctor[] };

/** One search result: a doctor at one clinic. */
export type DoctorMatch = { facility: Facility; doctor: PortalDoctor };

/** A doctor in the search results, with the clinics they matched at. */
export type DoctorResult = { doctor: PortalDoctor; clinics: DoctorMatch[] };

/**
 * The search results by doctor: a doctor at two clinics is one result with
 * both clinics under it. Doctors and clinics keep the order they came in.
 */
export const byDoctor = (matches: DoctorMatch[]): DoctorResult[] => {
  const found = new Map<number, DoctorResult>();
  matches.forEach(m => {
    const seen = found.get(m.doctor.id);
    if (seen) {
      seen.clinics.push(m);
    } else {
      found.set(m.doctor.id, { doctor: m.doctor, clinics: [m] });
    }
  });
  return [...found.values()];
};

/** "Dr. Sarah-Jane" → "dr sarah jane": lower case, letters and digits only. */
export const searchable = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * A health problem the patient can pick ("Hair & skin") to see the doctors
 * who treat it, at every clinic.
 */
export type HealthProblem = {
  id: string;
  label: string;
  /**
   * Starts of words in a doctor's department, specialty or qualification
   * that mean they treat it ("dermatolog" → Dermatology, Dermatologist).
   * A trailing space means the whole word ("ent " → ENT, not "Enteric").
   */
  treatedBy: string[];
  /** Words a patient may type for it in the search ("acne", "knee"). */
  words: string[];
};

/** The problems offered under the search box, in that order. */
export const HEALTH_PROBLEMS: HealthProblem[] = [
  {
    id: 'fever',
    label: 'Fever & cold',
    treatedBy: [
      'general medicine',
      'general physician',
      'general practi',
      'family medicine',
      'internal medicine',
      'physician',
    ],
    words: [
      'fever',
      'cold',
      'cough',
      'flu',
      'viral',
      'infection',
      'headache',
      'stomach',
      'vomiting',
      'acidity',
      'diarrhoea',
      'diarrhea',
      'typhoid',
      'malaria',
      'dengue',
      'bp',
      'diabetes',
      'sugar',
      'thyroid',
      'weakness',
    ],
  },
  {
    id: 'skin',
    label: 'Hair & skin',
    treatedBy: [
      'dermatolog',
      'skin',
      'hair',
      'cosmetolog',
      'tricholog',
      'venereolog',
    ],
    words: [
      'hair',
      'skin',
      'dandruff',
      'baldness',
      'acne',
      'pimple',
      'pimples',
      'rash',
      'rashes',
      'itch',
      'itching',
      'eczema',
      'psoriasis',
      'fungal',
      'pigmentation',
      'nail',
      'nails',
      'allergy',
      'dermatologist',
    ],
  },
  {
    id: 'bones',
    label: 'Bones & joints',
    treatedBy: [
      'orthopaed',
      'orthoped',
      'sports medicine',
      'rheumatolog',
      'physiotherap',
      'spine',
    ],
    words: [
      'bone',
      'bones',
      'joint',
      'joints',
      'knee',
      'back',
      'neck',
      'shoulder',
      'spine',
      'hip',
      'ankle',
      'wrist',
      'elbow',
      'muscle',
      'fracture',
      'sprain',
      'arthritis',
      'ortho',
      'orthopedic',
    ],
  },
  {
    id: 'ent',
    label: 'Ear, nose & throat',
    treatedBy: ['ent ', 'otolaryngolog', 'otorhinolaryngolog', 'ear nose'],
    words: [
      'ent',
      'ear',
      'ears',
      'earache',
      'nose',
      'throat',
      'sinus',
      'tonsil',
      'tonsils',
      'hearing',
      'snoring',
      'voice',
    ],
  },
  {
    id: 'child',
    label: 'Child health',
    treatedBy: ['paediatric', 'pediatric', 'child', 'neonat'],
    words: [
      'child',
      'children',
      'baby',
      'babies',
      'kid',
      'kids',
      'infant',
      'newborn',
      'vaccine',
      'vaccination',
      'paediatrician',
      'pediatrician',
    ],
  },
  {
    id: 'women',
    label: 'Women’s health',
    treatedBy: ['gynaecolog', 'gynecolog', 'obstetric', 'women'],
    words: [
      'women',
      'woman',
      'pregnancy',
      'pregnant',
      'period',
      'periods',
      'menstrual',
      'pcos',
      'pcod',
      'gynae',
      'gyne',
      'fertility',
      'menopause',
      'gynaecologist',
      'gynecologist',
    ],
  },
];

/** Does the doctor's department, specialty or qualification treat it? */
export function treats(doctor: PortalDoctor, problem: HealthProblem): boolean {
  const about = ` ${searchable(
    [doctor.departmentName, doctor.specialization, doctor.qualification]
      .filter(Boolean)
      .join(' '),
  )} `;
  return problem.treatedBy.some(start => about.includes(` ${start}`));
}

/**
 * The problems a search names: "acne" → Hair & skin, "knee pain" → Bones &
 * joints. A word being typed counts from 3 letters ("kne" → knee).
 */
export function problemsIn(query: string): HealthProblem[] {
  const typed = searchable(query).split(' ').filter(Boolean);
  return HEALTH_PROBLEMS.filter(problem =>
    typed.some(t =>
      problem.words.some(w => w === t || (t.length >= 3 && w.startsWith(t))),
    ),
  );
}

/**
 * Doctors for a search by doctor name or clinic name (the doctor's specialty
 * and department, and the clinic's address and pincode, count too). Every
 * word typed has to match; "Dr" is ignored,
 * since not every name has it. Name matches come first, then the doctors of
 * a matching clinic, each group in clinic order. (Then the doctors who treat a
 * problem it names, "skin": turned off for now, see "Find by problem".)
 */
export function searchDoctors(
  directory: ClinicDoctors[],
  query: string,
): DoctorMatch[] {
  const typed = searchable(query).split(' ').filter(Boolean);
  if (typed.length === 0) {
    return [];
  }
  const words = typed.filter(w => w !== 'dr');
  // Find by problem (disease) is turned off for now: uncomment to bring it back.
  // const named = problemsIn(query);
  const byName: DoctorMatch[] = [];
  const others: DoctorMatch[] = [];
  // const byProblem: DoctorMatch[] = [];
  directory.forEach(({ facility, doctors }) => {
    const clinic = searchable(`${facility.name} ${facility.city ?? ''}`);
    // Whole words or their start only: "ear" is not in "Near the station".
    const address = ` ${searchable(
      [facility.address, facility.state, facility.pincode].join(' '),
    )}`;
    doctors.forEach(doctor => {
      const name = searchable(doctor.fullName);
      const all = searchable(
        [name, doctor.specialization, doctor.departmentName, clinic].join(' '),
      );
      if (words.every(w => name.includes(w))) {
        byName.push({ facility, doctor });
      } else if (
        words.every(w => all.includes(w) || address.includes(` ${w}`))
      ) {
        others.push({ facility, doctor });
      }
      // else if (named.some(problem => treats(doctor, problem))) {
      //   byProblem.push({ facility, doctor });
      // }
    });
  });
  return [...byName, ...others /* , ...byProblem */];
}

/**
 * The doctors listed for a problem and/or "Near me" picked under the search
 * box: all who treat it, at the clinics near (in their order: nearest
 * first); with something typed too, only those the search finds. Nothing
 * picked: just the search.
 */
export function findDoctors(
  directory: ClinicDoctors[],
  query: string,
  problem: HealthProblem | null,
  /** "Near me": these clinics only, in this order. */
  clinicIds: number[] | null = null,
): DoctorMatch[] {
  if (problem == null && clinicIds == null) {
    return searchDoctors(directory, query);
  }
  const here = clinicIds
    ? clinicIds.flatMap(id => directory.filter(c => c.facility.id === id))
    : directory;
  const pool = searchable(query)
    ? searchDoctors(here, query)
    : here.flatMap(({ facility, doctors }) =>
        doctors.map(doctor => ({ facility, doctor })),
      );
  return problem ? pool.filter(m => treats(m.doctor, problem)) : pool;
}
