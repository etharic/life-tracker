import { addMonths, logicalDate, monthOf } from '../domain/dates';
import { linesOf, type Lines } from '../domain/lines';
import type { MonthCounts } from '../domain/shorts';

import {
  CHALLENGE_KINDS,
  DEFAULT_SETTINGS,
  emptyBank,
  type Achievement,
  type Bank,
  type DayEntry,
  type ISODate,
  type MonthId,
  type MonthRecord,
  type ChallengeItem,
  type ChallengeKind,
  emptyChallenges,
  type Settings,
  type YearRecord,
} from '../domain/types';
import { parseDay, serializeDay } from '../format/day';
import { parseMonth, serializeMonth } from '../format/month';
import { ACHIEVEMENTS, BANK, CHALLENGE_FILES, classify, SETTINGS } from '../format/paths';
import {
  parseAchievements,
  parseBank,
  parseChallenges,
  parseSettings,
  parseYear,
  serializeAchievements,
  serializeBank,
  serializeChallenges,
  serializeSettings,
  serializeYear,
} from '../format/records';
import { yearWithDefaults } from './cache-shape';
import { HELD, heldPath, withHeld } from './held';
import { migrateToJson } from './migrate';
import type { Store } from './store';
import { INDEX, readMonth, type MonthFiles, type Summaries } from './summary';

export interface JournalData {
  days: Record<ISODate, DayEntry>;
  months: Record<MonthId, MonthRecord>;
  years: Record<string, YearRecord>;
  bank: Bank;
  achievements: Achievement[];
  settings: Settings;
  challenges: Record<ChallengeKind, ChallengeItem[]>;
}

export function emptyJournal(): JournalData {
  return {
    days: {},
    months: {},
    years: {},
    bank: emptyBank(),
    achievements: [],
    settings: { ...DEFAULT_SETTINGS },
    challenges: emptyChallenges(),
  };
}

export type Parsed =
  | { t: 'day'; v: DayEntry }
  | { t: 'month'; v: MonthRecord }
  | { t: 'year'; v: YearRecord }
  | { t: 'bank'; v: Bank }
  | { t: 'achievements'; v: Achievement[] }
  | { t: 'settings'; v: Settings }
  | { t: 'challenges'; kind: ChallengeKind; v: ChallengeItem[] };

export function parseFile(path: string, text: string): Parsed | null {
  // An empty or cut off file is damaged, not a record with nothing in it.
  if (path.endsWith('.json') && !/^\uFEFF?\s*\{/.test(text)) throw new Error('Not a journal record');
  const kind = classify(path);
  switch (kind.type) {
    case 'day':
      return { t: 'day', v: parseDay(text, kind.date) };
    case 'month':
      return { t: 'month', v: parseMonth(text, kind.month) };
    case 'year':
      return { t: 'year', v: parseYear(text, kind.year) };
    case 'bank':
      return { t: 'bank', v: parseBank(text) };
    case 'achievements':
      return { t: 'achievements', v: parseAchievements(text) };
    case 'settings':
      return { t: 'settings', v: parseSettings(text) };
    case 'challenges':
      return { t: 'challenges', kind: kind.kind, v: parseChallenges(text) };
    default:
      return null;
  }
}

/** A parsed record written back as it is stored now (JSON). */
export function serializeParsed(p: Parsed): string {
  switch (p.t) {
    case 'day':
      return serializeDay(p.v);
    case 'month':
      return serializeMonth(p.v);
    case 'year':
      return serializeYear(p.v);
    case 'bank':
      return serializeBank(p.v);
    case 'achievements':
      return serializeAchievements(p.v);
    case 'settings':
      return serializeSettings(p.v);
    case 'challenges':
      return serializeChallenges(p.kind, p.v);
  }
}

export interface Opened extends JournalData {
  /** Months read whole from their own files: this one, the last, and any later. */
  live: MonthId[];
  lines: Lines;
  counts: Record<MonthId, MonthCounts>;
  through: MonthId;
  unreadable: string[];
}

/**
 * What the app needs to open: this month and the last from their files, and one small summary for all the time
 * before. `again` reads the whole journal instead, after files came from elsewhere.
 */
export async function openJournal(store: Store, sums: Summaries, now: Date, again = false): Promise<Opened> {
  const unreadable: string[] = [];
  const single = async <T>(path: string, pick: (p: Parsed) => T | null, none: T): Promise<T> => {
    let text: string | null = null;
    try {
      text = await store.readText(path);
      const v = text == null ? none : pick(parseFile(path, text)!);
      return v ?? none;
    } catch {
      unreadable.push(path);
      return (await readHeld(store, path).then((h) => (h ? pick(h) : null))) ?? none;
    }
  };
  await mergeHeldSingles(store);
  const settings = await single(SETTINGS, (p) => (p.t === 'settings' ? p.v : null), { ...DEFAULT_SETTINGS });
  const today = logicalDate(now, settings.dayStartHour);

  // Only the very first start walks the folder. Files from before 1.39 become JSON then.
  const first = again || !store.exists(`${INDEX}/all.json`);
  if (first) {
    const listed = await store.list();
    if (listed.some((f) => f.path.endsWith('.md') && classify(f.path).type !== 'other'))
      await migrateToJson(store, listed);
  }
  if (first) await sums.rebuild(today, !again);
  else await sums.open(today);
  await mergeHeld(store, sums);

  const { all } = sums;
  const data = emptyJournal();
  const live: MonthId[] = [];
  const until = addMonths(monthOf(today), 1);
  for (let m = addMonths(all.through, 1); m <= until; m = addMonths(m, 1)) live.push(m);
  for (const m of live) {
    const read = await readWithHeld(store, m);
    for (const d of read.days) data.days[d.date] = d;
    if (read.record) data.months[m] = read.record;
    unreadable.push(...read.unreadable);
  }
  data.settings = settings;
  data.years = Object.fromEntries(Object.entries(all.years).map(([y, v]) => [y, yearWithDefaults(v)]));
  for (const path of all.unreadable) {
    const c = classify(path);
    const held = c.type === 'year' ? await readHeld(store, path) : null;
    if (held?.t === 'year') data.years[held.v.year] = held.v;
  }
  data.bank = await single(BANK, (p) => (p.t === 'bank' ? p.v : null), emptyBank());
  data.achievements = await single(ACHIEVEMENTS, (p) => (p.t === 'achievements' ? p.v : null), []);
  for (const kind of CHALLENGE_KINDS)
    data.challenges[kind] = await single(CHALLENGE_FILES[kind], (p) => (p.t === 'challenges' ? p.v : null), []);
  return {
    ...data,
    live,
    lines: { ...all.lines, ...linesOf(Object.values(data.days)) },
    counts: all.counts,
    through: all.through,
    unreadable: [...new Set([...unreadable, ...all.unreadable])],
  };
}

/** What was entered while a record's own file could not be read. */
async function readHeld(store: Store, path: string): Promise<Parsed | null> {
  try {
    const text = await store.readText(heldPath(path));
    return text == null ? null : parseFile(path, text);
  } catch {
    return null;
  }
}

/** A month from its files. Until a damaged one is repaired, what was entered since is what can be shown. */
export async function readWithHeld(store: Store, month: MonthId): Promise<MonthFiles> {
  const read = await readMonth(store, month);
  for (const path of read.unreadable) {
    const held = await readHeld(store, path);
    if (held?.t === 'day') read.days.push(held.v);
    else if (held?.t === 'month') read.record = held.v;
  }
  return read;
}

const inMonth = (path: string) => ['day', 'month', 'year'].includes(classify(path).type);
const mergeHeldSingles = (store: Store) => mergeHeld(store, null);

/**
 * A record that reads well again takes in what was entered while it did not. One whose damaged file is gone
 * altogether becomes what was entered.
 */
async function mergeHeld(store: Store, sums: Summaries | null): Promise<void> {
  let changed = false;
  for (const h of await store.list(HELD)) {
    const path = h.path.slice(HELD.length + 1);
    const c = classify(path);
    if (inMonth(path) !== !!sums) continue;
    try {
      const [good, held] = [await store.readText(path), await store.readText(h.path)];
      if (held == null) continue;
      if (good != null) parseFile(path, good); // still damaged: it waits
      const both = good == null ? held : withHeld(path, good, held);
      parseFile(path, both);
      if (sums)
        await sums.before(
          c.type === 'day' ? monthOf(c.date) : c.type === 'month' ? c.month : c.type === 'year' ? c.year : '',
        );
      await store.writeText(path, both);
      await store.remove(h.path);
      changed = true;
    } catch {
      // What was entered stays where it is, for the next start.
    }
  }
  if (changed) await sums?.settle();
}
