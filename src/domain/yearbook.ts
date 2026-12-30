import { lastOfMonth, monthOf } from './dates';
import type { MonthLine } from './lines';
import { lastUseful } from './prompts';
import type { ISODate, MonthId, MonthRecord } from './types';

/**
 * The months that hang on a year's strip, oldest first: every one with something in it, once it was closed, or once
 * the time for closing it has passed.
 */
export function printedMonths(
  year: string,
  today: ISODate,
  lines: Record<MonthId, MonthLine>,
  months: Record<MonthId, MonthRecord | undefined>,
): MonthId[] {
  return Object.keys(lines)
    .filter((m) => {
      if (!m.startsWith(`${year}-`) || !lines[m].a || m > monthOf(today)) return false;
      return !!months[m]?.close || (lastUseful('month-close', m) ?? lastOfMonth(m)) < today;
    })
    .sort();
}

/** A month as one number that grows, for remembering the newest one that was printed. */
export const monthNumber = (m: MonthId) => Number(m.replace('-', ''));
