import { addDays, dayOfWeek } from './dates';
import type { DayLookup } from './progress';
import type { DayEntry, ISODate } from './types';

// ---------- Feeling by weekday ----------

export const WEEKDAY_WINDOW = 180;
export const WEEKDAY_MIN_DAYS = 8;
export const WEEKDAY_LEAD = 0.5;
export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export interface WeekdayFeeling {
  /** 1 = Monday ... 7 = Sunday */
  weekday: number;
  name: string;
  /** Average feeling, or null when fewer than WEEKDAY_MIN_DAYS days were rated. */
  avg: number | null;
  days: number;
}

/** Average feeling for each weekday over the last 180 days (today included). */
export function weekdayFeelings(day: DayLookup, today: ISODate): WeekdayFeeling[] {
  const sum = Array<number>(8).fill(0);
  const n = Array<number>(8).fill(0);
  for (let i = 0; i < WEEKDAY_WINDOW; i++) {
    const date = addDays(today, -i);
    const f = day(date)?.feeling;
    if (f == null) continue;
    const w = dayOfWeek(date);
    sum[w] += f;
    n[w] += 1;
  }
  return WEEKDAY_NAMES.map((name, i) => {
    const w = i + 1;
    return { weekday: w, name, days: n[w], avg: n[w] >= WEEKDAY_MIN_DAYS ? sum[w] / n[w] : null };
  });
}

/** "Saturdays tend to feel best", when one weekday leads the next best by at least 0.5. */
export function bestWeekdaySentence(rows: WeekdayFeeling[]): string | null {
  const shown = rows.filter((r) => r.avg != null).sort((a, b) => b.avg! - a.avg!);
  if (shown.length < 2) return null;
  if (shown[0].avg! - shown[1].avg! < WEEKDAY_LEAD) return null;
  return `${shown[0].name}s tend to feel best.`;
}

// ---------- Writing ----------

/** Words in a day's writing (split on whitespace). Titles are not counted. */
export function wordCount(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Words written in one year (the yearly book's line). */
export function wordsInYear(days: Iterable<DayEntry>, year: string): number {
  let n = 0;
  for (const d of days) if (d.date.startsWith(year)) n += wordCount(d.writing);
  return n;
}
