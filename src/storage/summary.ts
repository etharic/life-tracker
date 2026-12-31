import { addMonths, monthOf, monthDates } from '../domain/dates';
import { dayFromLine, linesOf, type Lines } from '../domain/lines';
import { countsOf, shortOf, type MonthCounts, type ShortMonth } from '../domain/shorts';
import type { DayEntry, ISODate, MonthId, MonthRecord, YearRecord } from '../domain/types';
import { classify, dayPath, monthFolder, yearPath } from '../format/paths';
import { parseFile } from './load';
import type { Store } from './store';

/**
 * The summaries: what the app reads instead of the whole journal. They can always be worked out again from the
 * journal's own files, which stay the only truth.
 *   all.json      one short line per month (domain/lines), what each was set up with (domain/shorts), the years
 *   2026.json     that year's days and months, whole
 *   on-11.json    the title and feeling of every 1 to 30 November there was, for "On this day"
 * They cover the months up to `through`. This month and the last are always read from their own files, so everyday
 * use never writes a summary; once a month the month before the last is added.
 */
export const INDEX = '.index';
const ALL = `${INDEX}/all.json`;
/** Months and years whose files are being changed: if the app stops in the middle, the next start reads them again. */
const CHANGING = `${INDEX}/changing.json`;
/** The first time, year by year: how far it got. If the app is closed in the middle, the next start goes on there. */
const BUILDING = `${INDEX}/building.json`;
const VERSION = 1;

export interface AllSummary {
  v: number;
  through: MonthId;
  lines: Lines;
  shorts: Record<MonthId, ShortMonth>;
  counts: Record<MonthId, MonthCounts>;
  years: Record<string, YearRecord>;
  /** Records that could not be read when they were added. */
  unreadable: string[];
}
export interface YearSummary {
  v: number;
  days: DayEntry[];
  months: MonthRecord[];
}
/** A day as "On this day" shows it. */
export interface OnDay {
  date: ISODate;
  title: string;
  feeling: number | null;
}

export interface MonthFiles {
  days: DayEntry[];
  record: MonthRecord | null;
  unreadable: string[];
}

/** Every record of one month, a few files at a time. */
export async function readMonth(store: Store, month: MonthId): Promise<MonthFiles> {
  const out: MonthFiles = { days: [], record: null, unreadable: [] };
  const files = (await store.list(monthFolder(month))).filter((f) => classify(f.path).type !== 'other');
  const BATCH = 8;
  for (let i = 0; i < files.length; i += BATCH) {
    await Promise.all(
      files.slice(i, i + BATCH).map(async ({ path }) => {
        try {
          const text = await store.readText(path);
          const p = text == null ? null : parseFile(path, text);
          if (p?.t === 'day') out.days.push(p.v);
          else if (p?.t === 'month') out.record = p.v;
        } catch {
          out.unreadable.push(path);
        }
      }),
    );
  }
  out.days.sort((a, b) => (a.date < b.date ? -1 : 1));
  return out;
}

async function readJson<T extends { v: number }>(store: Store, path: string): Promise<T | null> {
  try {
    const v = JSON.parse((await store.readText(path)) ?? 'null') as T | null;
    return v?.v === VERSION ? v : null;
  } catch {
    return null;
  }
}

const empty = (through: MonthId): AllSummary => ({
  v: VERSION,
  through,
  lines: {},
  shorts: {},
  counts: {},
  years: {},
  unreadable: [],
});

type OnFile = { v: number; days: OnDay[] };

export class Summaries {
  all: AllSummary = empty('');
  /** What is being changed, and how often it was since. */
  private changing = new Map<string, number>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private store: Store) {}

  /** Opens them for `today`, and puts right whatever is missing, unfinished or out of date. */
  open(today: ISODate): Promise<AllSummary> {
    return this.run(async () => {
      const until = addMonths(monthOf(today), -2);
      const all = await readJson<AllSummary>(this.store, ALL);
      if (!all) return this.build(until, true);
      this.all = all;
      const left = await readJson<{ v: number; ids: string[] }>(this.store, CHANGING);
      for (const id of [...(left?.ids ?? []), ...all.unreadable.map(idOf)]) this.changing.set(id, 1);
      const months: MonthId[] = [];
      for (let m = addMonths(all.through, 1); m <= until; m = addMonths(m, 1)) months.push(m);
      if (months.length || this.changing.size) await this.put(months, until > all.through ? until : all.through);
      return this.all;
    });
  }

  /** Everything again from the journal's files: the first time, or after a restore. */
  rebuild(today: ISODate, goOn = false): Promise<AllSummary> {
    return this.run(() => this.build(addMonths(monthOf(today), -2), goOn));
  }

  private async build(until: MonthId, goOn: boolean): Promise<AllSummary> {
    const ids = new Set<string>();
    for (const f of await this.store.list()) {
      const c = classify(f.path);
      if (c.type === 'day') ids.add(monthOf(c.date));
      else if (c.type === 'month') ids.add(c.month);
      else if (c.type === 'year') ids.add(c.year);
    }
    this.changing.clear();
    const half = goOn ? await readJson<AllSummary & { done: string[] }>(this.store, BUILDING) : null;
    const done: string[] = [];
    if (half?.through === until) {
      const { done: had, ...all } = half;
      done.push(...had);
      this.all = all;
    } else {
      this.all = empty(until);
      for (const f of await this.store.list(INDEX)) await this.store.remove(f.path);
    }
    const covered = [...ids].filter((m) => m.length === 4 || m <= until).sort();
    for (const year of new Set(covered.map((m) => m.slice(0, 4)))) {
      if (done.includes(year)) continue;
      done.push(year);
      await this.put(
        covered.filter((m) => m.startsWith(year)),
        until,
        done,
      );
    }
    await this.store.writeText(ALL, JSON.stringify(this.all));
    if (this.store.exists(BUILDING)) await this.store.remove(BUILDING);
    return this.all;
  }

  /**
   * Reads these months and years, and everything being changed, from their files, and puts them in place of what
   * the summaries had. `building`: the years there are so far, while they are made for the first time.
   */
  private async put(ids: string[], through: MonthId, building?: string[]): Promise<void> {
    const taken = new Map(this.changing);
    const list = [...new Set([...ids, ...taken.keys()])];
    const all: AllSummary = {
      ...this.all,
      through,
      lines: { ...this.all.lines },
      shorts: { ...this.all.shorts },
      counts: { ...this.all.counts },
      years: { ...this.all.years },
      unreadable: this.all.unreadable.filter((p) => !list.includes(idOf(p))),
    };
    const on = new Map<string, OnFile | null>();
    const byYear = new Map<string, MonthId[]>();
    for (const id of list) {
      if (id.length === 4) await this.putYearRecord(all, id);
      else if (id <= through) byYear.set(id.slice(0, 4), [...(byYear.get(id.slice(0, 4)) ?? []), id]);
    }
    for (const [year, months] of byYear) {
      const had = building ? null : await readJson<YearSummary>(this.store, yearFile(year));
      // The year's summary is gone or damaged: all of its months are read, not only these.
      const known = [...Object.keys(all.counts), ...months].filter((m) => m.startsWith(year));
      const need = had ? months : [...new Set(known)];
      const next: YearSummary = {
        v: VERSION,
        days: (had?.days ?? []).filter((d) => !need.includes(monthOf(d.date))),
        months: (had?.months ?? []).filter((m) => !need.includes(m.month)),
      };
      for (const m of need) {
        const read = await readMonth(this.store, m);
        all.unreadable = [...all.unreadable.filter((p) => idOf(p) !== m), ...read.unreadable];
        // A damaged day still counts as it did: a streak does not break because a file did.
        const lost = monthDates(m).filter((d) => read.unreadable.includes(dayPath(d)));
        const before = lost.map((d) => dayFromLine(all.lines[m], d)).filter((d): d is DayEntry => !!d);
        const line = linesOf([...read.days, ...before])[m];
        if (line) all.lines[m] = line;
        else delete all.lines[m];
        const short = read.record && shortOf(read.record);
        if (short) all.shorts[m] = short;
        else if (!read.unreadable.length) delete all.shorts[m];
        all.counts[m] = countsOf(read.days, read.record);
        if (read.record) next.months.push(read.record);
        next.days.push(...read.days);

        const mm = m.slice(5);
        if (!on.has(mm))
          on.set(mm, (await readJson<OnFile>(this.store, onFile(mm))) ?? (building ? { v: VERSION, days: [] } : null));
        const o = on.get(mm);
        if (o) o.days = [...o.days.filter((d) => monthOf(d.date) !== m), ...read.days.filter(shows).map(onDay)];
      }
      next.days.sort((a, b) => (a.date < b.date ? -1 : 1));
      next.months.sort((a, b) => (a.month < b.month ? -1 : 1));
      await this.store.writeText(yearFile(year), JSON.stringify(next));
    }
    for (const [mm, o] of on) if (o) await this.store.writeText(onFile(mm), JSON.stringify(o));
    this.all = all;
    // Last: until it says so, the old one stands and the months are read again at the next start.
    await this.store.writeText(building ? BUILDING : ALL, JSON.stringify(building ? { ...all, done: building } : all));
    for (const [id, n] of taken) if (this.changing.get(id) === n) this.changing.delete(id);
    if (this.changing.size) await this.mark();
    else if (this.store.exists(CHANGING)) await this.store.remove(CHANGING);
  }

  private async putYearRecord(all: AllSummary, year: string): Promise<void> {
    const path = yearPath(year);
    try {
      const text = await this.store.readText(path);
      const p = text == null ? null : parseFile(path, text);
      if (p?.t === 'year') all.years[year] = p.v;
      else delete all.years[year];
    } catch {
      all.unreadable.push(path);
    }
  }

  /** One whole year, up to `through`. Its summary is made again if it is missing. */
  year(year: string): Promise<YearSummary> {
    return this.run(async () => {
      const had = await readJson<YearSummary>(this.store, yearFile(year));
      if (had) return had;
      const months = Object.keys(this.all.counts).filter((m) => m.startsWith(year));
      if (!months.length) return { v: VERSION, days: [], months: [] };
      await this.put(months, this.all.through);
      return (await readJson<YearSummary>(this.store, yearFile(year)))!;
    });
  }

  /** Earlier years' entries on the same day of the year as `today`, newest first. */
  onThisDay(today: ISODate): Promise<OnDay[]> {
    const mm = today.slice(5, 7);
    return this.run(async () => {
      let o = await readJson<OnFile>(this.store, onFile(mm));
      if (!o) {
        const days: OnDay[] = [];
        for (const m of Object.keys(this.all.counts))
          if (m.endsWith(`-${mm}`)) days.push(...(await readMonth(this.store, m)).days.filter(shows).map(onDay));
        o = { v: VERSION, days };
        await this.store.writeText(onFile(mm), JSON.stringify(o));
      }
      return o.days
        .filter((d) => d.date.slice(4) === today.slice(4) && d.date < today)
        .sort((a, b) => (a.date < b.date ? 1 : -1));
    });
  }

  /** Before a file of a month (2026-03) or a year's own record (2026) changes. Newer months need nothing. */
  async before(id: string): Promise<void> {
    if (id.length > 4 && id > this.all.through) return;
    await this.run(async () => {
      const n = this.changing.get(id) ?? 0;
      this.changing.set(id, n + 1);
      if (!n) await this.mark();
    });
  }

  /** Brings what was changed up to date, once the files are saved. */
  settle(): Promise<void> {
    return this.run(async () => {
      if (this.changing.size) await this.put([], this.all.through);
    });
  }

  private mark(): Promise<void> {
    return this.store.writeText(CHANGING, JSON.stringify({ v: VERSION, ids: [...this.changing.keys()] }));
  }

  /** One thing after another, so that nothing reads a summary half written. */
  private run<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }
}

const yearFile = (y: string) => `${INDEX}/${y}.json`;
const onFile = (mm: string) => `${INDEX}/on-${mm}.json`;
/** The month, or for a year's own record the year, that a path belongs to. */
const idOf = (path: string): string => {
  const c = classify(path);
  return c.type === 'day' ? monthOf(c.date) : c.type === 'month' ? c.month : path.slice(0, 4);
};
const shows = (d: DayEntry) => !!(d.title.trim() || d.writing.trim() || d.feeling != null || d.media.length);
const onDay = (d: DayEntry): OnDay => ({ date: d.date, title: d.title, feeling: d.feeling });
