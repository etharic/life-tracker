import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { monthOf, monthOfWeek } from '../domain/dates';
import { currentRun, dayFromLine, didTick, longestRun } from '../domain/lines';
import { ringStat, runEndingToday, type RingStat } from '../domain/progress';
import { duePrompts, type PromptInput } from '../domain/prompts';
import {
  emptyDay,
  emptyMonth,
  emptyWeek,
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  type Category,
  type DayEntry,
  type ISODate,
  type MonthId,
  type MonthRecord,
  type MonthSetup,
  type WeekId,
} from '../domain/types';
import { usePhotos } from '@/photos/service';
import { useSyncState } from '../sync/scheduler';
import { useJournal } from '../state/journal';

export function useToday(): ISODate {
  return useJournal((s) => s.today);
}

export function useDay(date: ISODate): DayEntry {
  const day = useJournal((s) => s.days[date]);
  return useMemo(() => day ?? emptyDay(date), [day, date]);
}

export function useMonth(month: MonthId): MonthRecord {
  const rec = useJournal((s) => s.months[month]);
  return useMemo(() => rec ?? emptyMonth(month), [rec, month]);
}

export function useWeek(week: WeekId) {
  const rec = useJournal((s) => s.months[monthOfWeek(week)]?.weeks[week]);
  return useMemo(() => rec ?? emptyWeek(), [rec]);
}

/** Any day there is. An older one not read yet has its ticks and its feeling, without the words (domain/lines). */
export function useDayLookup() {
  const days = useJournal((s) => s.days);
  const lines = useJournal((s) => s.lines);
  return useMemo(() => (d: ISODate) => days[d] ?? dayFromLine(lines[monthOf(d)], d), [days, lines]);
}

export function useMonthsMap(): Map<MonthId, MonthRecord> {
  const months = useJournal((s) => s.months);
  return useMemo(() => new Map(Object.entries(months)), [months]);
}

export function usePromptInput(): PromptInput {
  const { today, months, years, settings } = useJournal(
    useShallow((s) => ({ today: s.today, months: s.months, years: s.years, settings: s.settings })),
  );
  const photosLate = usePhotos((s) => s.late);
  const copy = useSyncState((s) => (s.late ? 'late' : s.connected && s.lastSync != null ? 'fine' : null));
  return useMemo(
    () => ({
      today,
      months: new Map(Object.entries(months)),
      years: new Map(Object.entries(years)),
      settings,
      copy,
      photosLate,
    }),
    [today, months, years, settings, copy, photosLate],
  );
}

export function usePrompts() {
  const input = usePromptInput();
  return useMemo(() => duePrompts(input), [input]);
}

export function useStreaks() {
  const lines = useJournal((s) => s.lines);
  const today = useToday();
  return useMemo(() => ({ current: currentRun(lines, today), longest: longestRun(lines) }), [lines, today]);
}

/** Rings for a month, priority goal and skill hobby first. */
export function useMonthRings(month: MonthId) {
  const rec = useMonth(month);
  const lookup = useDayLookup();
  const today = useToday();
  return useMemo(() => {
    const goals = orderedGoals(rec.setup).map((c) => ringStat(month, c, today, lookup));
    const hobbies = orderedHobbies(rec.setup).map((c) => ringStat(month, c, today, lookup));
    return { goals, hobbies } satisfies { goals: RingStat[]; hobbies: RingStat[] };
  }, [rec, lookup, today, month]);
}

/** Priority goal first (it is starred), then the others in their usual order. */
export function orderedGoals(setup: MonthSetup | null) {
  if (!setup) return [...GOAL_CATEGORIES];
  return [setup.priority, ...GOAL_CATEGORIES.filter((c) => c !== setup.priority)];
}
export function orderedHobbies(setup: MonthSetup | null) {
  if (!setup) return [...HOBBY_CATEGORIES];
  return [setup.skill, ...HOBBY_CATEGORIES.filter((c) => c !== setup.skill)];
}

/** Current streak of ticks for one goal or hobby, while it holds the same bank entry. */
export function useItemStreak(category: Category, bankId: string | undefined) {
  const lines = useJournal((s) => s.lines);
  const months = useJournal((s) => s.months);
  const today = useToday();
  return useMemo(() => {
    if (!bankId) return 0;
    return runEndingToday(today, (d) => {
      const s = months[monthOf(d)]?.setup;
      const choice = s
        ? category in s.goals
          ? s.goals[category as keyof typeof s.goals]
          : s.hobbies[category as keyof typeof s.hobbies]
        : null;
      return choice?.bankId === bankId && didTick(lines, d, category);
    });
  }, [lines, months, today, category, bankId]);
}
