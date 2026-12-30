import * as Crypto from 'expo-crypto';
import { create } from 'zustand';

import { hourAchievements, roleAchievements, totalsBy } from '../domain/achievements';
import { bankNames, deleteEntry, moveEntry, reviveEntry } from '../domain/bank';
import { carryIds, idOfText } from '../domain/ids';
import type { ListAnswer } from '../domain/misogi';
import { monthsFromShorts, type MonthCounts } from '../domain/shorts';
import { emptyLine, hoursInMonth, lineLookup, withDay, type Lines } from '../domain/lines';
import { addMonths, currentZone, logicalDate, monthOf, monthOfWeek, weekDates } from '../domain/dates';
import {
  emptyDay,
  emptyMonth,
  emptyWeek,
  emptyYear,
  type Achievement,
  type Bank,
  HOBBY_CATEGORIES,
  outlookItems,
  type BankEntry,
  type BankKind,
  type Category,
  type DayEntry,
  type ISODate,
  type MonthId,
  type MonthRecord,
  type ChallengeItem,
  type ChallengeKind,
  type Settings,
  type WeekId,
  type WeekRecord,
  type YearRecord,
} from '../domain/types';
import { serializeDay } from '../format/day';
import { serializeMonth } from '../format/month';
import {
  ACHIEVEMENTS,
  BANK,
  classify,
  dayPath,
  monthPath,
  README,
  CHALLENGE_FILES,
  SETTINGS,
  yearPath,
} from '../format/paths';
import { readmeText } from '../format/readme';
import {
  serializeAchievements,
  serializeBank,
  serializeChallenges,
  serializeSettings,
  serializeYear,
} from '../format/records';
import { FileStore } from '../storage/file-store';
import { backupOnce } from '../storage/backup';
import { heldPath } from '../storage/held';
import { dayWithDefaults, monthWithDefaults } from '../storage/cache-shape';
import { emptyJournal, openJournal, readWithHeld, type JournalData, type Opened } from '../storage/load';
import { Summaries } from '../storage/summary';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

let writing: (path: string) => Promise<void> = async () => undefined;
/** Told of every file of the journal before it changes (the copy in Drive notes what to send). */
export function beforeEveryWrite(tell: typeof writing): void {
  writing = tell;
}

let store: FileStore | null = null;
export function journalStore(): FileStore {
  if (!store) store = new FileStore((path) => writing(path));
  return store;
}

// ---------- Writes: one queue per file, so quick successive saves land in order ----------

const queues = new Map<string, Promise<void>>();
/** Saves that failed, by path, with the text that could not be written: Retry writes them again. */
const failed = new Map<string, string>();
const writeListeners = new Set<(path: string) => void>();

/** Called after every local write (used to schedule Drive sync). */
export function onLocalWrite(cb: (path: string) => void): () => void {
  writeListeners.add(cb);
  return () => writeListeners.delete(cb);
}

const reloaded = new Set<() => void>();
/** Called after the journal was read again because files came from elsewhere. */
export function onReload(cb: () => void): () => void {
  reloaded.add(cb);
  return () => reloaded.delete(cb);
}

let sums: Summaries | null = null;
export function summaries(): Summaries {
  sums ??= new Summaries(journalStore());
  return sums;
}

let settling: ReturnType<typeof setTimeout> | undefined;
/** An older month was changed: its line in the summaries follows once the typing pauses. */
function settleSoon(): void {
  clearTimeout(settling);
  settling = setTimeout(() => void settleNow(), 1500);
}

export async function settleNow(): Promise<void> {
  clearTimeout(settling);
  await flushWrites();
  await summaries().settle();
  useJournal.setState({ counts: summaries().all.counts });
}

/** Records whose file could not be read. Their file is never written: what is entered waits beside it (storage/held). */
const damaged = new Set<string>();

/** Counts the saves, so that a reload notices one made while it was reading. */
let saves = 0;

function persist(record: string, text: string, id?: string): Promise<void> {
  saves++;
  const path = damaged.has(record) ? heldPath(record) : record;
  const prev = queues.get(path) ?? Promise.resolve();
  const covered = !!id && path === record && (id.length === 4 || id <= summaries().all.through);
  const next = prev
    .catch(() => undefined)
    // The summaries know first that something of theirs changes: closed in between, the next start puts them right.
    .then(() => (covered ? summaries().before(id) : undefined))
    .then(() => journalStore().writeText(path, text))
    .then(() => {
      // A later save of the same file carries everything, so an earlier failure is settled by it.
      if (failed.delete(path) && !failed.size) useJournal.setState({ saveError: null });
      if (path === record) writeListeners.forEach((cb) => cb(path));
      if (covered) settleSoon();
    });
  queues.set(path, next);
  next.catch((e: unknown) => {
    failed.set(path, text); // already the right place, also when it is tried again
    useJournal.setState({ saveError: `Could not save ${path}: ${String(e)}` });
  });
  return next;
}

/** Writes every failed save again (the Retry on the save notice). */
export async function retryFailedSaves(): Promise<void> {
  await Promise.allSettled([...failed].map(([path, text]) => persist(path, text)));
}

/** Everything entered is in its file, also what still waited for an older year to be read. */
export async function flushWrites(): Promise<void> {
  while (waiting.size) await Promise.allSettled([...waiting]);
  await written();
}

async function written(): Promise<void> {
  await Promise.allSettled([...queues.values()]);
}

/** Changes to an older day or month that has not been read yet. */
const waiting = new Set<Promise<void>>();
function later(id: string, change: () => void): void {
  const work: Promise<void> = useJournal
    .getState()
    .need(id)
    .then(change)
    .catch((e: unknown) => useJournal.setState({ saveError: `Could not save: ${String(e)}` }))
    .finally(() => waiting.delete(work));
  waiting.add(work);
}

// ---------- State ----------

export interface JournalState extends JournalData {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  saveError: string | null;
  unreadable: string[];
  /** One short line per month, from which everything over a long time is worked out (domain/lines). */
  lines: Lines;
  /** How much the lists have from each month up to `through`. */
  counts: Record<MonthId, MonthCounts>;
  /** The last month the summaries cover. Later ones are in `days` and `months` from the start. */
  through: MonthId;
  /** Which years (2026) and later months (2027-01) are in `days` and `months` whole. */
  whole: Record<string, true>;
  /** Everything of a day's or month's year, read once. `days` has nothing for an older day before this. */
  need(id: string): Promise<void>;
  today: ISODate;

  init(): Promise<void>;
  /** Reads the journal again. `again`: whole, because files came from elsewhere. */
  reload(again?: boolean): Promise<void>;
  refreshToday(): void;

  updateDay(date: ISODate, fn: (d: DayEntry) => void): void;
  updateMonth(month: MonthId, fn: (m: MonthRecord) => void): void;
  updateWeek(week: WeekId, fn: (w: WeekRecord) => void): void;
  updateYear(year: string, fn: (y: YearRecord) => void): void;
  updateBank(fn: (b: Bank) => void): void;
  updateSettings(fn: (s: Settings) => void): void;
  saveChallenge(kind: ChallengeKind, r: Omit<ChallengeItem, 'id' | 'added'> & { id?: string }): string;
  removeChallenge(kind: ChallengeKind, id: string): void;
  /** Puts a deleted one back, in its place. */
  restoreChallenge(kind: ChallengeKind, item: ChallengeItem, at: number): void;

  togglePriority(week: WeekId, id: string, onDate: ISODate): void;
  addBankEntry(kind: BankKind, category: Category, text: string): BankEntry;
  /** Moves an idea into a section, above the idea `before` (null: at the end). */
  moveBankEntry(kind: BankKind, id: string, to: Category, before: string | null): void;
  /** Deletes an idea; the months and achievements that used it keep it. */
  removeBankEntry(kind: BankKind, id: string): void;
  skipPrompt(home: { month?: MonthId; year?: string }, id: string, note: string): void;
  /** Looks for achievements a change in `month` can have earned; without one, in the last year. */
  checkAchievements(month?: MonthId): Achievement[];

  /**
   * The one owner of a misogi's judgement: year close, holding the misogi on Look back and Today's ••• menu
   * all call this. `forYear` is the misogi's own year (it is stored in the year before).
   * A changed judgement clears the list answer, so its one-tap question is asked again.
   */
  recordMisogi(forYear: string, done: boolean | null, on?: ISODate): void;
  /**
   * Applies the answer to a one-tap list question for the link of a misogi (`{ misogiYear }`)
   * or a month's Kevin's Rule (`{ month }`), and records that it was answered.
   */
  answerList(
    owner: { misogiYear: string } | { month: MonthId },
    which: 'activate' | 'outcome',
    answer: ListAnswer,
  ): void;
}

export function newId(prefix: string, taken: Set<string> = new Set()): string {
  for (;;) {
    const id = `${prefix}${Crypto.randomUUID().replace(/-/g, '').slice(0, 6)}`;
    if (!taken.has(id)) return id;
  }
}

function allBankIds(bank: Bank): Set<string> {
  const ids = new Set<string>();
  for (const list of [...Object.values(bank.goals), ...Object.values(bank.hobbies), bank.deleted])
    for (const e of list) ids.add(e.id);
  return ids;
}

/** The same months and achievements, each idea under its name in the bank. Whatever already has it is left as it is. */
export function withNames(bank: Bank, months: Record<MonthId, MonthRecord>, achievements: Achievement[]) {
  const names = bankNames(bank);
  const old = (x: { bankId: string; text: string }) => names.has(x.bankId) && names.get(x.bankId) !== x.text;
  const named = <X extends { bankId: string; text: string }>(x: X): X =>
    old(x) ? { ...x, text: names.get(x.bankId)! } : x;
  const all = <R extends object>(r: R) =>
    Object.fromEntries(Object.entries(r).map(([c, x]) => [c, named(x)])) as unknown as R;
  let next = months;
  for (const rec of Object.values(months)) {
    const s = rec.setup;
    if (!s || ![...Object.values(s.goals), ...Object.values(s.hobbies)].some(old)) continue;
    if (next === months) next = { ...months };
    next[rec.month] = { ...rec, setup: { ...s, goals: all(s.goals), hobbies: all(s.hobbies) } };
  }
  return { months: next, achievements: achievements.some(old) ? achievements.map(named) : achievements };
}

/** Week priorities' done flags are derived from the day files of that week. */
function syncPriorityFlags(week: WeekRecord, weekId: WeekId, days: Record<ISODate, DayEntry>): void {
  const done = new Set(weekDates(weekId).flatMap((d) => days[d]?.prioritiesDone.map((p) => p.id) ?? []));
  for (const p of week.priorities) p.done = done.has(p.id);
}

interface Records {
  days: Record<ISODate, DayEntry>;
  months: Record<MonthId, MonthRecord>;
}
const named = (list: MonthRecord[]) =>
  withNames(useJournal.getState().bank, Object.fromEntries(list.map((m) => [m.month, monthWithDefaults(m)])), [])
    .months;

/** What one year's files have, up to `through`: from its summary, without putting it in the store. */
export async function readYear(year: string): Promise<Records> {
  const got = await summaries().year(year);
  const days = Object.fromEntries(got.days.map((d) => [d.date, dayWithDefaults(d)]));
  const months = [...got.months];
  // Of a damaged record, what was entered since.
  for (const path of useJournal.getState().unreadable) {
    const c = classify(path);
    if (!path.startsWith(year) || (c.type !== 'day' && c.type !== 'month')) continue;
    const month = c.type === 'day' ? monthOf(c.date) : c.month;
    if (month > summaries().all.through) continue;
    const held = await readWithHeld(journalStore(), month);
    for (const d of held.days) days[d.date] ??= d;
    if (held.record && !months.some((m) => m.month === month)) months.push(held.record);
  }
  return { days, months: named(months) };
}

async function readLive(month: MonthId): Promise<Records> {
  const got = await readWithHeld(journalStore(), month);
  return { days: Object.fromEntries(got.days.map((d) => [d.date, d])), months: named(got.record ? [got.record] : []) };
}

const reading = new Map<string, Promise<void>>();

/** Whether everything the files have for a day or month is in the store. */
export function isWhole(s: Pick<JournalState, 'whole' | 'through'>, id: string): boolean {
  const month = id.slice(0, 7);
  return !!s.whole[month > s.through ? month : id.slice(0, 4)];
}

export const useJournal = create<JournalState>()((set, get) => ({
  ...emptyJournal(),
  status: 'loading',
  error: null,
  saveError: null,
  unreadable: [],
  lines: {},
  counts: {},
  through: '',
  whole: {},
  today: logicalDate(new Date(), 4),

  async init() {
    try {
      // Storage that is full or shut right now must not keep the journal closed: the copy is tried again next time.
      await backupOnce(journalStore()).catch(() => undefined);
      await get().reload(false);
      const s = get();
      if (!s.settings.firstUse && !damaged.has(SETTINGS)) s.updateSettings((x) => void (x.firstUse = s.today));
      // Rewritten when a new version explains more, never while the note in it cannot be read.
      const readme = readmeText(get().settings.noteToReaders);
      if (!damaged.has(SETTINGS) && (await journalStore().readText(README)) !== readme) void persist(README, readme);
      get().checkAchievements();
      // A recording interrupted by the app closing is attached to its day now.
      void import('./recordings').then((m) => m.recoverRecordings()).catch(() => undefined);
    } catch (e) {
      set({ status: 'error', error: String(e) });
    }
  },

  async reload(again = true) {
    // Saves still on their way land first, so reading the files never brings back an older copy.
    // The same for one made while they are read: then they are read once more.
    let data: Opened;
    let before: number;
    do {
      before = saves;
      await flushWrites();
      data = await openJournal(journalStore(), summaries(), new Date(), again);
    } while (saves !== before);
    const { unreadable, live, ...rest } = data;
    damaged.clear();
    for (const p of unreadable) damaged.add(p);
    set({
      ...rest,
      whole: Object.fromEntries(live.map((m) => [m, true as const])),
      ...withNames(
        data.bank,
        { ...monthsFromShorts(summaries().all.shorts, data.bank), ...data.months },
        data.achievements,
      ),
      unreadable,
      status: 'ready',
      error: null,
      today: logicalDate(new Date(), data.settings.dayStartHour),
    });
    if (again) reloaded.forEach((cb) => cb());
  },

  refreshToday() {
    const today = logicalDate(new Date(), get().settings.dayStartHour);
    if (today !== get().today) {
      set({ today });
      get().checkAchievements();
    }
  },

  async need(id) {
    const s = get();
    const month = id.length === 4 ? '' : id.slice(0, 7);
    const key = month > s.through ? month : id.slice(0, 4);
    if (s.whole[key] || (key.length === 4 && key > s.through.slice(0, 4))) return;
    let work = reading.get(key);
    if (!work) {
      work = (async () => {
        // What is on its way to the files lands first, and a year is read as its files are now.
        await written();
        await summaries().settle();
        const { days, months } = key.length === 4 ? await readYear(key) : await readLive(key);
        const now = get();
        set({
          // Whatever is there already is as new or newer.
          days: { ...days, ...now.days },
          months: {
            ...now.months,
            ...Object.fromEntries(Object.entries(months).filter(([m]) => now.months[m]?.brief || !now.months[m])),
          },
          whole: { ...now.whole, [key]: true },
        });
      })().finally(() => reading.delete(key));
      reading.set(key, work);
    }
    return work;
  },

  updateDay(date, fn) {
    // An older day that has not been read yet: first what is there, then the change to it.
    if (!isWhole(get(), date)) return later(date, () => get().updateDay(date, fn));
    const day = clone(get().days[date] ?? emptyDay(date));
    fn(day);
    // A day filled in later was lived in a zone nobody noted, so only today gets one.
    if (date === get().today) day.zone = currentZone();
    const days = { ...get().days, [date]: day };
    const month = monthOf(date);
    const line = withDay(get().lines[month] ?? emptyLine(), day);
    set(line ? { days, lines: { ...get().lines, [month]: line } } : { days });
    void persist(dayPath(date), serializeDay(day), month);
    // A tick can earn an achievement: hours on a hobby at once, a past month's day for the rest.
    // Never revoked, only added.
    if (line && (month < monthOf(get().today) || HOBBY_CATEGORIES.some((c) => day.hobbies[c])))
      get().checkAchievements(month);
  },

  updateMonth(month, fn) {
    if (!isWhole(get(), month)) return later(month, () => get().updateMonth(month, fn));
    const rec = clone(get().months[month] ?? emptyMonth(month));
    fn(rec);
    // The outlook is edited as plain text in several places; its items keep their ids and ticks here, in one.
    const items = carryIds(rec.outlookItems, outlookItems(rec.setup?.outlook ?? ''), (t) => idOfText('o', t));
    rec.outlookItems = items;
    rec.outlookDone = rec.outlookDone.filter((id) => items.some((o) => o.id === id));
    set({ months: { ...get().months, [month]: rec } });
    void persist(monthPath(month), serializeMonth(rec), month);
  },

  updateWeek(week, fn) {
    get().updateMonth(monthOfWeek(week), (m) => {
      const w = m.weeks[week] ?? emptyWeek();
      fn(w);
      syncPriorityFlags(w, week, get().days);
      m.weeks[week] = w;
    });
  },

  updateYear(year, fn) {
    const rec = clone(get().years[year] ?? emptyYear(year));
    fn(rec);
    set({ years: { ...get().years, [year]: rec } });
    void persist(yearPath(year), serializeYear(rec), year);
  },

  updateBank(fn) {
    const bank = clone(get().bank);
    fn(bank);
    // An idea's name is kept in the bank alone. Months and achievements show it from there, so nothing else is saved.
    set({ bank, ...withNames(bank, get().months, get().achievements) });
    void persist(BANK, serializeBank(bank));
  },

  updateSettings(fn) {
    const before = get().settings;
    const settings = clone(before);
    fn(settings);
    set({ settings, today: logicalDate(new Date(), settings.dayStartHour) });
    void persist(SETTINGS, serializeSettings(settings));
    if (settings.noteToReaders !== before.noteToReaders) void persist(README, readmeText(settings.noteToReaders));
  },

  saveChallenge(kind, r) {
    const ID_PREFIX = { rejections: 'r', bucket: 'b', experiments: 'e' } as const;
    const list = clone(get().challenges[kind]);
    const i = r.id ? list.findIndex((x) => x.id === r.id) : -1;
    let id = r.id ?? '';
    if (i >= 0) list[i] = { ...list[i], ...r, id: list[i].id };
    else {
      id = newId(ID_PREFIX[kind], new Set(list.map((x) => x.id)));
      list.push({ ...r, id, added: get().today });
    }
    set({ challenges: { ...get().challenges, [kind]: list } });
    void persist(CHALLENGE_FILES[kind], serializeChallenges(kind, list));
    return id;
  },

  restoreChallenge(kind, item, at) {
    const list = get().challenges[kind].filter((x) => x.id !== item.id);
    list.splice(Math.min(at, list.length), 0, item);
    set({ challenges: { ...get().challenges, [kind]: list } });
    void persist(CHALLENGE_FILES[kind], serializeChallenges(kind, list));
  },

  removeChallenge(kind, id) {
    const list = get().challenges[kind].filter((x) => x.id !== id);
    set({ challenges: { ...get().challenges, [kind]: list } });
    void persist(CHALLENGE_FILES[kind], serializeChallenges(kind, list));
  },

  togglePriority(week, id, onDate) {
    const s = get();
    const dates = weekDates(week);
    const doneOn = dates.filter((d) => s.days[d]?.prioritiesDone.some((p) => p.id === id));
    if (doneOn.length) {
      for (const d of doneOn)
        s.updateDay(d, (x) => void (x.prioritiesDone = x.prioritiesDone.filter((p) => p.id !== id)));
    } else {
      const date = dates.includes(onDate) ? onDate : dates[0];
      const p = s.months[monthOfWeek(week)]?.weeks[week]?.priorities.find((x) => x.id === id);
      if (p) s.updateDay(date, (x) => void x.prioritiesDone.push({ id, text: p.text }));
    }
    s.updateWeek(week, () => undefined);
  },

  addBankEntry(kind, category, text) {
    const clean = text.trim();
    const list = (get().bank[kind] as Record<string, BankEntry[]>)[category] ?? [];
    const existing = list.find((e) => e.text.toLowerCase() === clean.toLowerCase());
    if (existing) {
      if (existing.retired)
        get().updateBank((b) => {
          const e = (b[kind] as Record<string, BankEntry[]>)[category].find((x) => x.id === existing.id);
          if (e) e.retired = false;
        });
      return existing;
    }
    let back: BankEntry | null = null;
    if (get().bank.deleted.some((e) => e.kind === kind && e.text.toLowerCase() === clean.toLowerCase()))
      get().updateBank((b) => void (back = reviveEntry(b, kind, category, clean)));
    if (back) return back;
    const entry: BankEntry = {
      id: newId(kind === 'goals' ? 'g' : 'h', allBankIds(get().bank)),
      text: clean,
      added: get().today,
      retired: false,
    };
    get().updateBank((b) => void (b[kind] as Record<string, BankEntry[]>)[category].push(entry));
    return entry;
  },

  moveBankEntry(kind, id, to, before) {
    get().updateBank((b) => moveEntry(b, kind, id, to, before));
  },

  removeBankEntry(kind, id) {
    get().updateBank((b) => deleteEntry(b, kind, id));
  },

  skipPrompt(home, id, note) {
    if (home.year) get().updateYear(home.year, (y) => void (y.skipped = note));
    else if (home.month) get().updateMonth(home.month, (m) => void (m.skipped[id] = note));
  },

  recordMisogi(forYear, done, on) {
    const home = String(Number(forYear) - 1);
    const m = get().years[home]?.nextMisogi;
    if (!m) return;
    if (m.done === done && (done !== true || !on || m.doneOn === on)) return;
    get().updateYear(home, (y) => {
      const n = y.nextMisogi!;
      if (n.done !== done && n.link) n.link.outcomeConfirmed = null;
      n.done = done;
      n.doneOn = done === true ? (on ?? get().today) : null;
    });
  },

  answerList(owner, which, answer) {
    const s = get();
    const link =
      'misogiYear' in owner
        ? s.years[String(Number(owner.misogiYear) - 1)]?.nextMisogi?.link
        : s.months[owner.month]?.kevinLink;
    if (!link) return;
    const item = s.challenges[link.kind].find((x) => x.id === link.id);
    if (item && answer.patch) s.saveChallenge(link.kind, { ...item, ...answer.patch });
    const mark = (l: { confirmed: boolean | null; outcomeConfirmed: boolean | null }) => {
      if (which === 'activate') l.confirmed = !answer.dismiss;
      else l.outcomeConfirmed = !answer.dismiss;
    };
    if ('misogiYear' in owner)
      s.updateYear(String(Number(owner.misogiYear) - 1), (y) => void (y.nextMisogi?.link && mark(y.nextMisogi.link)));
    else s.updateMonth(owner.month, (m) => void (m.kevinLink && mark(m.kevinLink)));
  },

  checkAchievements(month) {
    const s = get();
    const months = new Map(Object.entries(s.months));
    const now = monthOf(s.today);
    const span: [MonthId, MonthId] = month ? [month, addMonths(month, 2)] : [addMonths(now, -12), now];
    const roles = roleAchievements(months, lineLookup(s.lines), s.today, s.achievements, span);
    const totals = totalsBy(months, (m, c) => hoursInMonth(s.lines, m, c, s.today));
    const found = [...roles, ...hourAchievements(totals, s.today, [...s.achievements, ...roles])];
    if (found.length) {
      const achievements = [...s.achievements, ...found];
      set({ achievements });
      void persist(ACHIEVEMENTS, serializeAchievements(achievements));
    }
    return found;
  },
}));
