/** Fifty invented years: every number worked out from the short lines equals the one from the days themselves. */
import { hobbyTotals, newAchievements, roleAchievements, totalsBy } from '../src/domain/achievements';
import { addDays, monthOf } from '../src/domain/dates';
import {
  currentRun,
  datesOf,
  dayFromLine,
  filledInYear,
  hoursInMonth,
  linesOf,
  longestRun,
  withDay,
} from '../src/domain/lines';
import { goodDayPatterns } from '../src/domain/patterns';
import { currentStreak, isActive, longestStreak, ringStat } from '../src/domain/progress';
import {
  emptyDay,
  emptyMonth,
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  type DayEntry,
  type MonthRecord,
} from '../src/domain/types';

let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

const TODAY = '2076-12-30';
const days: Record<string, DayEntry> = {};
const months = new Map<string, MonthRecord>();
for (let d = '2026-12-01'; d <= TODAY; d = addDays(d, 1)) {
  const m = monthOf(d);
  if (!months.has(m)) {
    const pick = (k: string) => ({ text: k, bankId: `${k}${Math.floor(rnd() * 2)}` });
    const c = Object.fromEntries([...GOAL_CATEGORIES, ...HOBBY_CATEGORIES].map((x) => [x, pick(x)]));
    const setup = { goals: c, hobbies: c, priority: 'health', skill: 'creative' } as unknown as MonthRecord['setup'];
    months.set(m, { ...emptyMonth(m), setup });
  }
  if (rnd() < 0.02) continue;
  const e = emptyDay(d);
  if (rnd() < 0.8) e.feeling = Math.floor(rnd() * 11);
  for (const g of GOAL_CATEGORIES) e.goals[g] = rnd() < 0.85;
  for (const h of HOBBY_CATEGORIES) if ((e.hobbies[h] = rnd() < 0.7) && rnd() < 0.2) e.hobbyHours[h] = 2.5;
  if (rnd() < 0.3) e.prioritiesDone = [{ id: 'p1', text: 'Ship it' }];
  if (rnd() < 0.4) e.writing = 'Some words';
  if (rnd() < 0.2) e.media = [{ kind: 'photo', path: 'media/a.jpg' }];
  if (rnd() < 0.05) Object.assign(e, { ...emptyDay(d), writing: 'Only words' });
  days[d] = e;
}
const lines = linesOf(Object.values(days));
const full = (d: string) => days[d];
const brief = (d: string) => dayFromLine(lines[monthOf(d)], d);

it('gives the same streaks, hours, achievements and rings', () => {
  expect(datesOf(lines)).toEqual(Object.keys(days).sort());
  expect(currentStreak(TODAY, brief)).toBe(currentStreak(TODAY, full));
  expect(longestStreak(datesOf(lines), brief)).toBe(longestStreak(Object.keys(days), full));
  expect([...hobbyTotals(months, brief, TODAY)]).toEqual([...hobbyTotals(months, full, TODAY)]);
  const earned = newAchievements(months, full, TODAY, []);
  expect(earned.length).toBeGreaterThan(5);
  expect(newAchievements(months, brief, TODAY, [])).toEqual(earned);
  expect(goodDayPatterns(brief, TODAY)).toEqual(goodDayPatterns(full, TODAY));
  for (const m of ['2026-12', '2050-02', '2076-12'])
    for (const c of [...GOAL_CATEGORIES, ...HOBBY_CATEGORIES])
      expect(ringStat(m, c, TODAY, brief)).toEqual(ringStat(m, c, TODAY, full));
});

it('counts bits as it would count days', () => {
  expect(currentRun(lines, TODAY)).toBe(currentStreak(TODAY, full));
  expect(longestRun(lines)).toBe(longestStreak(Object.keys(days), full));
  expect(filledInYear(lines, '2050')).toBe(
    Object.values(days).filter((d) => d.date.startsWith('2050') && isActive(d)).length,
  );
  for (const today of [TODAY, '2050-02-10'])
    expect([...totalsBy(months, (m, c) => hoursInMonth(lines, m, c, today))]).toEqual([
      ...hobbyTotals(months, full, today),
    ]);
  // A month without any day in it ends a run.
  const { '2050-02': _, ...gap } = lines;
  const days2 = Object.keys(days).filter((d) => !d.startsWith('2050-02'));
  expect(longestRun(gap)).toBe(longestStreak(days2, full));
});

it('an edited day finds what it earned by looking at three months', () => {
  const all = roleAchievements(months, brief, TODAY, []);
  const one = all[3];
  const others = all.filter((a) => a !== one);
  expect(roleAchievements(months, brief, TODAY, others, [one.months[2], one.months[2]])).toEqual([one]);
  expect(roleAchievements(months, brief, TODAY, all, ['2050-01', '2050-03'])).toEqual([]);
});

it('a hobby ticked after fifty years is worked out at once', () => {
  const t = performance.now();
  const day = { ...emptyDay('2076-12-30'), hobbies: { ...emptyDay('x').hobbies, creative: true } };
  for (let i = 0; i < 20; i++) {
    const next = { ...lines, '2076-12': withDay(lines['2076-12'], day) ?? lines['2076-12'] };
    currentRun(next, TODAY);
    longestRun(next);
    totalsBy(months, (m, c) => hoursInMonth(next, m, c, TODAY));
  }
  const ms = (performance.now() - t) / 20;
  console.log(`one tick: ${ms.toFixed(1)} ms on this PC`);
  expect(ms).toBeLessThan(40);
});

it('gives back each day’s feeling, ticks and hours', () => {
  for (const e of Object.values(days)) {
    const b = brief(e.date)!;
    expect([b.feeling, b.goals, b.hobbies, b.hobbyHours, b.prioritiesDone.length > 0]).toEqual([
      e.feeling,
      e.goals,
      e.hobbies,
      e.hobbyHours,
      e.prioritiesDone.length > 0,
    ]);
  }
});

it('stays small: fifty years in one short file', () => {
  const size = JSON.stringify(lines).length;
  console.log(`600 months: ${Math.round(size / 1024)} KB`);
  expect(size).toBeLessThan(400 * 1024);
});

it('a day saved again unchanged changes nothing, and an emptied day leaves its line', () => {
  const e = days['2050-02-10'] ?? days['2050-02-11'];
  const line = lines['2050-02'];
  expect(withDay(line, e)).toBeNull();
  const gone = withDay(line, emptyDay(e.date))!;
  expect(dayFromLine(gone, e.date)).toBeUndefined();
  expect(withDay(gone, e)).toEqual(line);
});
