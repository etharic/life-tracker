import { addDays } from './dates';
import type { ISODate, MonthId } from './types';

/**
 * Apple Health, one value per day. It never counts for a streak, and a reading that is missing stays missing: it is
 * never a zero. Kept in 2026/2026-12/health.json, beside the days it belongs to.
 */
export interface HealthDay {
  /** The night before: minutes asleep, and when it began and ended by the clock on the wall. */
  sleep?: { minutes: number; bed: string; wake: string };
  heart?: number;
  hrv?: number;
  vo2?: number;
  steps?: number;
  exercise?: number;
  daylight?: number;
  weight?: number;
  workouts?: Workout[];
}
export interface Workout {
  type: string;
  start: string;
  minutes: number;
  km?: number;
}
export type HealthMonth = Record<ISODate, HealthDay>;

export type Metric = 'sleep' | 'heart' | 'hrv' | 'vo2' | 'steps' | 'exercise' | 'daylight' | 'weight';

interface MetricInfo {
  label: string;
  /** As Apple Shortcuts calls it. */
  names: string[];
  show: (v: number) => string;
  /** Joins "Your good days". */
  signal?: (v: string) => string;
}

export const hoursMinutes = (min: number): string => {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  return h ? (m % 60 ? `${h} h ${m % 60} min` : `${h} h`) : `${m} min`;
};
const whole = (v: number) => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ',');

export const METRICS: Record<Metric, MetricInfo> = {
  sleep: { label: 'Sleep', names: ['Sleep'], show: hoursMinutes, signal: (v) => `Days after more than ${v} of sleep` },
  steps: { label: 'Steps', names: ['Steps'], show: whole, signal: (v) => `Days with more than ${v} steps` },
  exercise: {
    label: 'Exercise',
    names: ['Exercise Minutes', 'Exercise Time'],
    show: hoursMinutes,
    signal: (v) => `Days with more than ${v} of exercise`,
  },
  daylight: {
    label: 'Daylight',
    names: ['Time in Daylight', 'Time In Daylight'],
    show: hoursMinutes,
    signal: (v) => `Days with more than ${v} of daylight`,
  },
  heart: { label: 'Resting heart rate', names: ['Resting Heart Rate'], show: (v) => `${Math.round(v)} bpm` },
  hrv: { label: 'Heart rate variability', names: ['Heart Rate Variability'], show: (v) => `${Math.round(v)} ms` },
  vo2: { label: 'Cardio fitness', names: ['VO2 Max', 'Cardio Fitness'], show: (v) => v.toFixed(1) },
  weight: { label: 'Weight', names: ['Weight'], show: (v) => `${v.toFixed(1)} kg` },
};
export const METRIC_KEYS = Object.keys(METRICS) as Metric[];

export const valueOf = (d: HealthDay | undefined, m: Metric): number | undefined =>
  m === 'sleep' ? d?.sleep?.minutes : d?.[m];

/** A number as an iPhone writes it, in English or in German: 1234.5, 1,234.5, 1.234,5 and 62,5. */
export function readNumber(text: string, counts = false): number | null {
  const t = text.trim().replace(/[\s\u00a0\u202f'’]/g, '');
  const m = /^-?[\d.,]+/.exec(t)?.[0];
  if (!m || !/\d/.test(m)) return null;
  const last = Math.max(m.lastIndexOf('.'), m.lastIndexOf(','));
  const seps = m.replace(/[^.,]/g, '');
  // One sign with three digits after it is a thousand only for things that are counted; the same sign twice always is.
  const grouped = last >= 0 && m.length - last === 4 && (counts || seps.length > 1) && new Set(seps).size === 1;
  const n =
    last < 0 || grouped
      ? Number(m.replace(/[.,]/g, ''))
      : Number(`${m.slice(0, last).replace(/[.,]/g, '')}.${m.slice(last + 1)}`);
  return Number.isFinite(n) ? n : null;
}

/** "2026-09-15 07:25:44 +0200": the clock on the wall, and the moment. */
function readTime(text: string): { wall: string; at: number } | null {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})? ?([+-]\d{2}):?(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const at = Date.parse(`${m[1]}T${m[2]}${m[3] ?? ':00'}${m[4]}:${m[5]}`);
  return Number.isNaN(at) ? null : { wall: `${m[1]}T${m[2]}`, at };
}

const MIN = 60_000;
const minutes = (v: number, unit: string) => (/^h/i.test(unit) ? v * 60 : /^s/i.test(unit) ? v / 60 : v);
const round = (v: number, digits = 0) => Math.round(v * 10 ** digits) / 10 ** digits;

/**
 * What the shortcut handed over, one line for each reading:
 *   day      Steps   <start>  <end>  8123  count        one day's total or average, as the Health app shows it
 *   sample   Sleep   <start>  <end>  REM                 one stretch of a night
 *   workout  Running <start>  <end>  6.2   km
 * `made`: the day it was read. Totals count up to the day before, since that day is over; the week's first day may
 * have been cut off, so it is left out. Lines that make no sense are passed over.
 */
export function readHealth(text: string, made: ISODate, days = 8): HealthMonth {
  const out: HealthMonth = {};
  const day = (d: ISODate) => (out[d] ??= {});
  const first = addDays(made, 1 - days);
  const nights: { from: number; to: number; bed: string; wake: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [kind, label = '', from = '', to = '', value = '', unit = ''] = line.split('\t').map((x) => x.trim());
    const start = readTime(from);
    if (!start) continue;
    const end = readTime(to) ?? start;
    const date = start.wall.slice(0, 10);
    if (kind === 'sample' && METRICS.sleep.names.includes(label)) {
      if (!/bed|awake|bett|wach/i.test(value) && end.at > start.at)
        nights.push({ from: start.at, to: end.at, bed: start.wall, wake: end.wall });
    } else if (kind === 'workout' && label && date >= first && end.at > start.at) {
      const km = readNumber(value);
      const w: Workout = { type: label, start: start.wall.slice(11), minutes: round((end.at - start.at) / MIN) };
      if (km) w.km = round(/^mi/i.test(unit) ? km * 1.609344 : /^m$/i.test(unit) ? km / 1000 : km, 2);
      const list = (day(date).workouts ??= []);
      if (!list.some((x) => x.start === w.start && x.type === w.type)) list.push(w);
    } else if (kind === 'day' && date >= first && date < made) {
      const m = METRIC_KEYS.find((k) => k !== 'sleep' && METRICS[k].names.includes(label));
      const v = readNumber(value, m === 'steps');
      if (!m || m === 'sleep' || v == null || v <= 0) continue;
      const n =
        m === 'exercise' || m === 'daylight'
          ? round(minutes(v, unit))
          : m === 'weight'
            ? round(/^lb/i.test(unit) ? v * 0.45359237 : /^st/i.test(unit) ? v * 6.35029318 : v, 1)
            : m === 'steps'
              ? round(v)
              : round(v, 1);
      if (n > 0) day(date)[m] = n;
    }
  }
  for (const [date, sleep] of nightsOf(nights)) if (date > first && date <= made) day(date).sleep = sleep;
  return out;
}

/** Stretches of sleep as nights. Each belongs to the day it ended on; watch and phone may both have written it down. */
function nightsOf(list: { from: number; to: number; bed: string; wake: string }[]) {
  const nights: { asleep: number; to: number; bed: string; wake: string }[] = [];
  for (const s of [...list].sort((a, b) => a.from - b.from)) {
    const n = nights[nights.length - 1];
    if (!n || s.from - n.to > 120 * MIN) nights.push({ asleep: s.to - s.from, to: s.to, bed: s.bed, wake: s.wake });
    else if (s.to > n.to) {
      n.asleep += s.to - Math.max(s.from, n.to);
      n.to = s.to;
      n.wake = s.wake;
    }
  }
  const days = new Map<ISODate, { minutes: number; bed: string; wake: string; longest: number }>();
  for (const n of nights) {
    const date = n.wake.slice(0, 10);
    const d = days.get(date) ?? { minutes: 0, bed: '', wake: '', longest: 0 };
    d.minutes += round(n.asleep / MIN);
    // A nap adds to the time asleep; bedtime and waking are the night's.
    if (n.asleep > d.longest) Object.assign(d, { longest: n.asleep, bed: n.bed.slice(11), wake: n.wake.slice(11) });
    days.set(date, d);
  }
  return [...days].map(([date, { minutes: m, bed, wake }]) => [date, { minutes: m, bed, wake }] as const);
}

/** New readings over the ones there are: the later one counts, and what the new one lacks stays. */
export function withHealth(had: HealthMonth, got: HealthMonth): HealthMonth {
  const out = { ...had };
  for (const [date, d] of Object.entries(got)) {
    const workouts = [...(had[date]?.workouts ?? [])];
    for (const w of d.workouts ?? []) {
      const i = workouts.findIndex((x) => x.start === w.start && x.type === w.type);
      if (i < 0) workouts.push(w);
      else workouts[i] = w;
    }
    out[date] = { ...had[date], ...d, ...(workouts.length ? { workouts } : {}) };
  }
  return out;
}

/** For each metric of a month: how many days had it, and their sum. All years are read from these. */
export type HealthSums = Partial<Record<Metric, [days: number, sum: number]>>;
export function sumsOf(month: HealthMonth): HealthSums {
  const out: HealthSums = {};
  for (const d of Object.values(month))
    for (const m of METRIC_KEYS) {
      const v = valueOf(d, m);
      if (v == null) continue;
      const [n, sum] = out[m] ?? [0, 0];
      out[m] = [n + 1, round(sum + v, 1)];
    }
  return out;
}
export function averageOf(sums: (HealthSums | undefined)[], m: Metric): number | null {
  let days = 0;
  let sum = 0;
  for (const s of sums) {
    days += s?.[m]?.[0] ?? 0;
    sum += s?.[m]?.[1] ?? 0;
  }
  return days ? sum / days : null;
}

/** The one quiet line on a day's page: "7 h 12 min asleep, 23:10 to 06:40 · 8,123 steps · 35 min exercise". */
export function healthLine(d: HealthDay | undefined): string {
  if (!d) return '';
  return [
    d.sleep ? `${hoursMinutes(d.sleep.minutes)} asleep` : '',
    d.steps ? `${whole(d.steps)} steps` : '',
    ...(d.workouts ?? []).map((w) => `${w.type} ${w.km ? `${w.km} km` : hoursMinutes(w.minutes)}`),
    d.exercise && !d.workouts?.length ? `${hoursMinutes(d.exercise)} exercise` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

// ---------- The file ----------

const KEYS: Record<Exclude<Metric, 'sleep'>, string> = {
  heart: 'resting_heart_rate',
  hrv: 'heart_rate_variability_ms',
  vo2: 'vo2_max',
  steps: 'steps',
  exercise: 'exercise_minutes',
  daylight: 'daylight_minutes',
  weight: 'weight_kg',
};

export function serializeHealth(month: MonthId, h: HealthMonth): string {
  const days = Object.fromEntries(
    Object.keys(h)
      .sort()
      .map((date) => {
        const d = h[date];
        return [
          date,
          {
            ...(d.sleep ? { asleep_minutes: d.sleep.minutes, bedtime: d.sleep.bed, wake_time: d.sleep.wake } : {}),
            ...Object.fromEntries(
              (Object.keys(KEYS) as (keyof typeof KEYS)[]).filter((k) => d[k] != null).map((k) => [KEYS[k], d[k]]),
            ),
            ...(d.workouts?.length ? { workouts: d.workouts } : {}),
          },
        ];
      }),
  );
  return `${JSON.stringify({ format: 'journal-v2', type: 'health', month, days }, null, 2)}\n`;
}

/** Throws for a damaged file, so that it is never written over. */
export function parseHealth(text: string): HealthMonth {
  const raw = JSON.parse(text) as { type?: string; days?: Record<ISODate, Record<string, unknown>> };
  if (raw?.type !== 'health' || !raw.days) throw new Error('Not a health file');
  const out: HealthMonth = {};
  for (const [date, d] of Object.entries(raw.days)) {
    const day: HealthDay = {};
    if (typeof d.asleep_minutes === 'number')
      day.sleep = { minutes: d.asleep_minutes, bed: String(d.bedtime ?? ''), wake: String(d.wake_time ?? '') };
    for (const [k, name] of Object.entries(KEYS)) {
      const v = d[name];
      if (typeof v === 'number') day[k as keyof typeof KEYS] = v;
    }
    if (Array.isArray(d.workouts)) day.workouts = d.workouts as Workout[];
    out[date] = day;
  }
  return out;
}
