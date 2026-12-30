import { bankNames } from './bank';
import { monthHighlightRows } from './lists';
import {
  emptyMonth,
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  type Bank,
  type DayEntry,
  type GoalCategory,
  type HobbyCategory,
  type ListLink,
  type MonthId,
  type MonthRecord,
  type MonthSetup,
} from './types';

/** What a month was set up with, by id: enough for how often an idea was used, runs, hours and achievements. */
export interface ShortMonth {
  /** The ideas of the four goals and the four hobbies, in the order of their categories. */
  i: string[];
  /** The priority goal and the skill hobby, by category. */
  p: GoalCategory;
  k: HobbyCategory;
  /** The day it was closed. */
  c?: string;
  /** The reminders of it that were cleared. */
  x?: string[];
  /** The challenge that became its Kevin's Rule, as "bucket:id". */
  r?: string;
}

export function shortOf(m: MonthRecord): ShortMonth | null {
  const s = m.setup;
  if (!s) return null;
  return {
    i: [...GOAL_CATEGORIES.map((c) => s.goals[c].bankId), ...HOBBY_CATEGORIES.map((c) => s.hobbies[c].bankId)],
    p: s.priority,
    k: s.skill,
    ...(m.close ? { c: m.close.closedOn } : {}),
    ...(m.kevinLink ? { r: `${m.kevinLink.kind}:${m.kevinLink.id}` } : {}),
    ...(Object.keys(m.skipped).length ? { x: Object.keys(m.skipped) } : {}),
  };
}

/** Months shaped like the records themselves, with the names from the bank and without their words. */
export function monthsFromShorts(shorts: Record<MonthId, ShortMonth>, bank: Bank): Record<MonthId, MonthRecord> {
  const names = bankNames(bank);
  const pick = (id: string) => ({ bankId: id, text: names.get(id) ?? '' });
  const out: Record<MonthId, MonthRecord> = {};
  for (const [month, s] of Object.entries(shorts)) {
    const rec = emptyMonth(month);
    rec.brief = true;
    rec.setup = {
      goals: Object.fromEntries(GOAL_CATEGORIES.map((c, n) => [c, pick(s.i[n])])) as MonthSetup['goals'],
      hobbies: Object.fromEntries(HOBBY_CATEGORIES.map((c, n) => [c, pick(s.i[n + 4])])) as MonthSetup['hobbies'],
      priority: s.p,
      priorityKind: 'build',
      skill: s.k,
      weeklyChecks: { check_1: '', check_2: '', check_3: '' },
      outlook: '',
      extremeThing: '',
    };
    if (s.c) rec.close = { closedOn: s.c, keepPriority: true, keepSkill: true, keepLineup: true };
    if (s.r) {
      const [kind, id] = [s.r.slice(0, s.r.indexOf(':')), s.r.slice(s.r.indexOf(':') + 1)];
      // Both questions of a month long gone count as answered.
      rec.kevinLink = { kind: kind as ListLink['kind'], id, confirmed: true, outcomeConfirmed: true };
    }
    for (const id of s.x ?? []) rec.skipped[id] = '';
    out[month] = rec;
  }
  return out;
}

/** How much each list in Look back has from one month. */
export interface MonthCounts {
  titles: number;
  weekHighlights: number;
  weeks: number;
  highlights: number;
  kevin: number;
}

export function countsOf(days: DayEntry[], m: MonthRecord | null | undefined): MonthCounts {
  const weeks = Object.values(m?.weeks ?? {});
  return {
    titles: days.filter((d) => d.title.trim()).length,
    weekHighlights: weeks.filter((w) => w.highlight).length,
    weeks: weeks.filter((w) => w.started || w.priorities.length).length,
    highlights: m ? monthHighlightRows([m]).length : 0,
    kevin: m?.setup?.extremeThing ? 1 : 0,
  };
}
