import {
  addDays,
  addMonths,
  addWeeks,
  daysBetween,
  lastOfMonth,
  monthName,
  monthOf,
  monthOfWeek,
  weekIndexInMonth,
  weekMonday,
  weekOf,
  weekSunday,
} from './dates';
import { reviewHeld } from './misogi';
import type { ISODate, MonthId, MonthRecord, Settings, WeekId, YearRecord } from './types';

export type PromptKind = 'week-close' | 'month-close' | 'year-close' | 'setup' | 'week-start' | 'backup';

export interface Prompt {
  id: string;
  kind: PromptKind;
  /** WeekId, MonthId or year. */
  ref: string;
  due: ISODate;
  title: string;
  detail: string;
}

const ORDER: PromptKind[] = ['week-close', 'month-close', 'year-close', 'setup', 'week-start', 'backup'];

export function promptId(kind: PromptKind, ref: string): string {
  return `${kind}:${ref}`;
}

export function parsePromptId(id: string): { kind: PromptKind; ref: string } | null {
  const i = id.indexOf(':');
  if (i < 0) return null;
  const kind = id.slice(0, i) as PromptKind;
  if (!ORDER.includes(kind)) return null;
  return { kind, ref: id.slice(i + 1) };
}

/** Where a prompt's "skipped" note is stored: the month file (or year file for year-close). */
export function promptHome(kind: PromptKind, ref: string): { month?: MonthId; year?: string } {
  switch (kind) {
    case 'week-close':
    case 'week-start':
      return { month: monthOfWeek(ref) };
    case 'month-close':
    case 'setup':
      return { month: ref };
    case 'year-close':
      return { year: ref };
    case 'backup':
      return {};
  }
}

/**
 * The last day a reminder is still worth showing; after it, it goes away by itself (skipped or
 * not). A ritual has its moment and one period of grace: a week's start only during that week, a
 * week's close until the next week ends, a month's setup only during that month, a month's close
 * until the next month ends, the year's review until the end of January. Nothing in the files is
 * removed: a skip note stays where it was written. The backup never expires.
 */
export function lastUseful(kind: PromptKind, ref: string): ISODate | null {
  switch (kind) {
    case 'week-start':
      return weekSunday(ref);
    case 'week-close':
      return addDays(weekSunday(ref), 7);
    case 'setup':
      return lastOfMonth(ref);
    case 'month-close':
      return lastOfMonth(addMonths(ref, 1));
    case 'year-close':
      return `${Number(ref) + 1}-01-31`;
    case 'backup':
      return null;
  }
}

function expired(kind: PromptKind, ref: string, today: ISODate): boolean {
  const last = lastUseful(kind, ref);
  return !!last && last < today;
}

export function weekLabel(week: WeekId): string {
  return `Week ${weekIndexInMonth(week)}`;
}

export interface PromptInput {
  today: ISODate;
  months: Map<MonthId, MonthRecord>;
  years: Map<string, YearRecord>;
  settings: Settings;
  /** The copy in Drive, when it is in use. 'late': nothing has arrived for a week although something waits. */
  copy?: 'fine' | 'late' | null;
  /** How many photos, videos and recordings have waited for Google Photos for more than a week. */
  photosLate?: number;
}

/** Is this prompt answered (done) regardless of skipping? */
export function isPromptDone(kind: PromptKind, ref: string, input: PromptInput): boolean {
  const { months, years } = input;
  switch (kind) {
    case 'week-close':
      return !!months.get(monthOfWeek(ref))?.weeks[ref]?.closed;
    case 'week-start':
      return !!months.get(monthOfWeek(ref))?.weeks[ref]?.started;
    case 'setup':
      return !!months.get(ref)?.setup;
    case 'month-close':
      return !!months.get(ref)?.close;
    case 'year-close':
      return reviewHeld(years.get(ref), ref);
    case 'backup':
      return false;
  }
}

export function isPromptSkipped(kind: PromptKind, ref: string, input: PromptInput): boolean {
  const home = promptHome(kind, ref);
  if (home.year) return input.years.get(home.year)?.skipped != null;
  if (home.month) return promptId(kind, ref) in (input.months.get(home.month)?.skipped ?? {});
  return false;
}

function describe(kind: PromptKind, ref: string): { title: string; detail: string } {
  switch (kind) {
    case 'week-close':
      return {
        title: `Close ${weekLabel(ref).toLowerCase()}`,
        detail: `${monthName(monthOfWeek(ref))}, commitments and highlight`,
      };
    case 'week-start':
      return { title: `Start ${weekLabel(ref).toLowerCase()}`, detail: 'Outlook and this week’s commitments' };
    case 'setup':
      return { title: `Set up ${monthName(ref)}`, detail: 'Goals, hobbies, commitments and Kevin’s Rule' };
    case 'month-close':
      return { title: `Close ${monthName(ref)}`, detail: 'Kevin’s Rule, extreme incident, next month' };
    case 'year-close':
      return { title: `Review ${ref}`, detail: 'Defining moment, next year’s misogi, a sealed note' };
    case 'backup':
      return ref === 'copy'
        ? { title: 'Google Drive', detail: 'Nothing has arrived there for a week. Everything is still on this iPhone' }
        : { title: 'Save a ZIP', detail: 'Once a month: a copy of the journal somewhere off this iPhone' };
  }
}

function make(kind: PromptKind, ref: string, due: ISODate): Prompt {
  return { id: promptId(kind, ref), kind, ref, due, ...describe(kind, ref) };
}

function latest(...dates: (ISODate | null | undefined)[]): ISODate | null {
  return dates.reduce<ISODate | null>((a, d) => (d && (!a || d > a) ? d : a), null);
}

/**
 * 'copy' when the copy in Drive has failed for a week. Without Drive, the month id 30 days after the last saved ZIP.
 * While the copy works, nothing.
 */
export function backupDue(input: PromptInput): 'copy' | MonthId | null {
  const { today, settings, copy } = input;
  if (copy) return copy === 'late' ? 'copy' : null;
  const last = latest(settings.lastBackup, settings.lastFullBackup) ?? settings.firstUse ?? today;
  return addDays(last, 30) <= today ? monthOf(today) : null;
}

function ago(days: number): string {
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

/** The line under Export: when the last ZIP was saved. */
export function backupLine(settings: Settings, today: ISODate): string {
  const zip = latest(settings.lastBackup, settings.lastFullBackup);
  return zip ? `Last ZIP ${ago(daysBetween(zip, today))}` : 'No ZIP saved yet';
}

/**
 * Every prompt that is due and neither done nor skipped, oldest first.
 * Only the latest week, month and year to close are asked: after time away, Today shows last week
 * and last month, never a column of every one missed. Older ones are simply not asked for.
 */
export function duePrompts(input: PromptInput): Prompt[] {
  const { today, months, settings } = input;
  const start = settings.firstUse ?? today;
  const out: Prompt[] = [];
  const add = (kind: PromptKind, ref: string, due: ISODate) => {
    if (expired(kind, ref, today) || isPromptDone(kind, ref, input) || isPromptSkipped(kind, ref, input)) return;
    out.push(make(kind, ref, due));
  };

  // Week close: the latest week whose Sunday has come (this week on Sunday, else last week).
  const thisWeek = weekOf(today);
  const lastDone = weekSunday(thisWeek) <= today ? thisWeek : addWeeks(thisWeek, -1);
  if (weekSunday(lastDone) >= start) add('week-close', lastDone, weekSunday(lastDone));
  // Week start: only the current week (setting last week's priorities later has no use).
  add('week-start', thisWeek, weekMonday(thisWeek));

  // Month setup: the current month.
  add('setup', monthOf(today), `${monthOf(today)}-01`);

  // Month close and year close: the latest set-up month whose last day has come.
  const yearsWithSetup = new Set<string>();
  let lastMonth: MonthId | null = null;
  for (const [month, rec] of months) {
    if (!rec.setup) continue;
    yearsWithSetup.add(month.slice(0, 4));
    if (lastOfMonth(month) <= today && (!lastMonth || month > lastMonth)) lastMonth = month;
  }
  if (lastMonth) add('month-close', lastMonth, lastOfMonth(lastMonth));
  // A year with a misogi or a sealed note from the year before has its review even if no month was set up.
  for (const [y, rec] of input.years) {
    const following = String(Number(y) + 1);
    if (rec.nextMisogi || rec.sealedNote) yearsWithSetup.add(following);
  }
  // So does a year the journal was used in, set-up months or not.
  const closing = today.slice(5) >= '12-25' ? today.slice(0, 4) : String(Number(today.slice(0, 4)) - 1);
  if (settings.firstUse && settings.firstUse.slice(0, 4) <= closing) yearsWithSetup.add(closing);
  const lastYear = [...yearsWithSetup]
    .filter((y) => `${y}-12-25` <= today)
    .sort()
    .pop();
  if (lastYear) add('year-close', lastYear, `${lastYear}-12-25`);

  const backup = backupDue(input);
  if (backup) out.push(make('backup', backup, today));
  if (input.photosLate) {
    const n = input.photosLate;
    out.push({
      ...make('backup', 'photos', today),
      title: 'Google Photos',
      detail: `${n} ${n === 1 ? 'file has' : 'files have'} waited for more than a week. ${n === 1 ? 'It is' : 'They are'} still on this iPhone`,
    });
  }

  return out.sort((a, b) => (a.due === b.due ? ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) : a.due < b.due ? -1 : 1));
}

/**
 * Reminders cleared from Today that are still worth doing, newest first: they wait in Plan under
 * "Cleared from Today" until done or until their moment has passed (see lastUseful).
 */
export function clearedPrompts(input: PromptInput): Prompt[] {
  const out: Prompt[] = [];
  const keep = (kind: PromptKind, ref: string) => !expired(kind, ref, input.today) && !isPromptDone(kind, ref, input);
  for (const rec of input.months.values()) {
    for (const id of Object.keys(rec.skipped)) {
      const p = parsePromptId(id);
      if (p && p.kind !== 'year-close' && p.kind !== 'backup' && keep(p.kind, p.ref))
        out.push(make(p.kind, p.ref, dueOf(p.kind, p.ref)));
    }
  }
  for (const [y, rec] of input.years) {
    if (rec.skipped != null && keep('year-close', y)) out.push(make('year-close', y, `${y}-12-25`));
  }
  return out.sort((a, b) => (a.due > b.due ? -1 : a.due < b.due ? 1 : 0));
}

function dueOf(kind: PromptKind, ref: string): ISODate {
  switch (kind) {
    case 'week-close':
      return weekSunday(ref);
    case 'week-start':
      return weekMonday(ref);
    case 'month-close':
      return lastOfMonth(ref);
    case 'year-close':
      return `${ref}-12-25`;
    default:
      return `${ref}-01`;
  }
}
