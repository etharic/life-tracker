import { addMonths, daysInMonth, monthOf } from './dates';
import { isActive, runEndingToday } from './progress';
import {
  emptyDay,
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  HOUR_PER_TICK,
  isGoalCategory,
  type Category,
  type DayEntry,
  type HobbyCategory,
  type ISODate,
  type MonthId,
} from './types';

/**
 * A month in one short line: for every day whether it was filled in, what was ticked and how it felt. Fifty years
 * are 600 of them, so streaks, hours, achievements, patterns and percentages over a lifetime come from one small
 * file, without opening a single day. A line can always be worked out again from its days.
 */
export interface MonthLine {
  /** One bit for each day, day 1 the lowest: filled in, did one of the week's commitments, wrote, has attachments. */
  a: number;
  p: number;
  w: number;
  m: number;
  /** The same for each goal and each hobby, in the order of their categories. */
  g: number[];
  h: number[];
  /** The feeling of each day as one character: 0 to 9, a for 10, - for none. Cut off after the last one. */
  f: string;
  /** Time on a hobby where it was not the hour a tick stands for: "19:creative" is 2.5. */
  x?: Record<string, number>;
}

const bit = (date: ISODate) => 1 << (Number(date.slice(8)) - 1);

export function emptyLine(): MonthLine {
  return { a: 0, p: 0, w: 0, m: 0, g: [0, 0, 0, 0], h: [0, 0, 0, 0], f: '' };
}

/** The line with one day put in place of what it had for that day. Null when nothing changed. */
export function withDay(line: MonthLine, day: DayEntry): MonthLine | null {
  const b = bit(day.date);
  const n = Number(day.date.slice(8));
  const put = (bits: number, on: boolean) => (on ? bits | b : bits & ~b);
  const feelings = line.f.padEnd(n, '-').split('');
  feelings[n - 1] = day.feeling == null ? '-' : day.feeling.toString(36);
  const x = Object.fromEntries(Object.entries(line.x ?? {}).filter(([k]) => !k.startsWith(`${n}:`)));
  for (const c of HOBBY_CATEGORIES) if (day.hobbyHours[c] != null) x[`${n}:${c}`] = day.hobbyHours[c];
  const next: MonthLine = {
    a: put(line.a, isActive(day)),
    p: put(line.p, day.prioritiesDone.length > 0),
    w: put(line.w, day.writing.trim() !== ''),
    m: put(line.m, day.media.length > 0),
    g: GOAL_CATEGORIES.map((c, i) => put(line.g[i], day.goals[c])),
    h: HOBBY_CATEGORIES.map((c, i) => put(line.h[i], day.hobbies[c])),
    f: feelings.join('').replace(/-+$/, ''),
    ...(Object.keys(x).length ? { x } : {}),
  };
  return JSON.stringify(next) === JSON.stringify(line) ? null : next;
}

/** What a line knows about a day, shaped like the day itself. Undefined for a day with nothing in it. */
export function dayFromLine(line: MonthLine | undefined, date: ISODate): DayEntry | undefined {
  const b = bit(date);
  if (!line || !(line.a & b)) return undefined;
  const n = Number(date.slice(8));
  const day = emptyDay(date);
  day.brief = true;
  const f = line.f[n - 1];
  if (f && f !== '-') day.feeling = parseInt(f, 36);
  GOAL_CATEGORIES.forEach((c, i) => (day.goals[c] = !!(line.g[i] & b)));
  HOBBY_CATEGORIES.forEach((c, i) => {
    day.hobbies[c] = !!(line.h[i] & b);
    const x = line.x?.[`${n}:${c}`];
    if (x != null) day.hobbyHours[c as HobbyCategory] = x;
  });
  // Stand-ins: that there was something, not what.
  if (line.p & b) day.prioritiesDone = [{ id: '', text: '' }];
  if (line.w & b) day.writing = '…';
  if (line.m & b) day.media = [{ kind: 'photo', path: '' }];
  return day;
}

/** Every filled-in day of the lines, oldest first. */
export function datesOf(lines: Record<MonthId, MonthLine>): ISODate[] {
  const out: ISODate[] = [];
  for (const m of Object.keys(lines).sort())
    for (let n = 1; n <= daysInMonth(m); n++)
      if (lines[m].a & (1 << (n - 1))) out.push(`${m}-${String(n).padStart(2, '0')}`);
  return out;
}

export type Lines = Record<MonthId, MonthLine>;

export function linesOf(days: Iterable<DayEntry>): Lines {
  const out: Lines = {};
  for (const d of days) {
    const m = monthOf(d.date);
    out[m] = withDay(out[m] ?? emptyLine(), d) ?? out[m] ?? emptyLine();
  }
  return out;
}

export const lineLookup = (lines: Lines) => (date: ISODate) => dayFromLine(lines[monthOf(date)], date);

export const isFilled = (lines: Lines, date: ISODate) => !!((lines[monthOf(date)]?.a ?? 0) & bit(date));

export function didTick(lines: Lines, date: ISODate, c: Category): boolean {
  const l = lines[monthOf(date)];
  if (!l) return false;
  const bits = isGoalCategory(c) ? l.g[GOAL_CATEGORIES.indexOf(c)] : l.h[HOBBY_CATEGORIES.indexOf(c)];
  return !!(bits & bit(date));
}

/** How many of the lowest `days` bits are set. */
export function count(bits: number, days = 31): number {
  let n = 0;
  for (let b = days < 31 ? bits & ((1 << days) - 1) : bits; b; b &= b - 1) n++;
  return n;
}

/**
 * A line is never changed, only replaced, so what was counted from it holds for as long as it exists: after a tick
 * only that month is counted again, however many years there are.
 */
function remembered<T>(work: (line: MonthLine, month: MonthId) => T) {
  const known = new WeakMap<MonthLine, T>();
  return (line: MonthLine, month: MonthId): T => {
    let v = known.get(line);
    if (v === undefined) known.set(line, (v = work(line, month)));
    return v;
  };
}

export const currentRun = (lines: Lines, today: ISODate) => runEndingToday(today, (d) => isFilled(lines, d));

/** Of one month: filled from the first day on, up to the last day, the longest run, and how long it is. */
const runsOf = remembered((line, month) => {
  const days = daysInMonth(month);
  let run = 0;
  let best = 0;
  let lead = 0;
  for (let i = 0; i < days; i++) {
    run = line.a & (1 << i) ? run + 1 : 0;
    if (run === i + 1) lead = run;
    if (run > best) best = run;
  }
  return { lead, best, trail: run, days, next: addMonths(month, 1) };
});

/** The longest run of filled-in days ever. */
export function longestRun(lines: Lines): number {
  let best = 0;
  let run = 0;
  let next = '';
  for (const m of Object.keys(lines).sort()) {
    const r = runsOf(lines[m], m);
    if (next !== m) run = 0;
    best = Math.max(best, r.best, run + r.lead);
    run = r.lead === r.days ? run + r.days : r.trail;
    next = r.next;
  }
  return best;
}

export function filledInYear(lines: Lines, year: string): number {
  let n = 0;
  for (const m in lines) if (m.startsWith(year)) n += count(lines[m].a);
  return n;
}

function hours(l: MonthLine, until: number): Record<HobbyCategory, number> {
  const out = Object.fromEntries(HOBBY_CATEGORIES.map((c, i) => [c, count(l.h[i], until) * HOUR_PER_TICK])) as Record<
    HobbyCategory,
    number
  >;
  for (const [k, v] of Object.entries(l.x ?? {})) {
    const [d, c] = k.split(':');
    if (Number(d) <= until) out[c as HobbyCategory] += v - HOUR_PER_TICK;
  }
  return out;
}
const allHours = remembered((l) => hours(l, 31));

/** Hours on one kind of hobby in a month, up to and including today. */
export function hoursInMonth(lines: Lines, month: MonthId, c: HobbyCategory, today: ISODate): number {
  const l = lines[month];
  const now = today.slice(0, 7);
  if (!l || month > now) return 0;
  return (month === now ? hours(l, Number(today.slice(8))) : allHours(l, month))[c];
}
