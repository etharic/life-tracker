import { addMonths, monthOf } from '../domain/dates';
import {
  parseHealth,
  readHealth,
  serializeHealth,
  sumsOf,
  withHealth,
  type HealthMonth,
  type HealthSums,
} from '../domain/health';
import {
  addVisits,
  before,
  dayOf,
  parseVisits,
  readNotes,
  serializeVisits,
  takeNotes,
  withMonth,
  type Note,
  type Place,
  type Visit,
} from '../domain/places';
import type { ISODate, MonthId } from '../domain/types';
import { monthFolder } from '../format/paths';
import type { Store } from './store';
import { INDEX } from './summary';

/**
 * Health and places: one file of each per month beside the days, which never touch the days themselves. What Clearline
 * hands over waits in an inbox outside the journal until it is in those files; taken in twice, it stays one.
 */
export const healthPath = (m: MonthId) => `${monthFolder(m)}/health.json`;
export const placesPath = (m: MonthId) => `${monthFolder(m)}/places.json`;
const HEALTH_SUMS = `${INDEX}/health.json`;
const PLACES = `${INDEX}/places.json`;
const VERSION = 1;
/** Before any phone could have noted anything. */
const FIRST: MonthId = '1970-01';
/** Months read between two notes of how far a summary is. */
const NOTED = 60;

/** Notes from outside, in the order they were written. */
export interface Inbox {
  /** Health handed over, each with the moment it was. */
  health(): Promise<{ name: string; at: number; text: string }[]>;
  /** Everything the recorder wrote; new lines go to a new file from then on. */
  places(): Promise<{ name: string; text: string }[]>;
  done(name: string): Promise<void>;
}

/** Whether a file of ours reads well: null when it is not one. */
export function sideReadable(path: string, text: string): boolean | null {
  const m = /^\d{4}\/\d{4}-\d{2}\/(health|places)\.json$/.exec(path);
  if (!m) return null;
  try {
    if (m[1] === 'health') parseHealth(text);
    else parseVisits(text);
    return true;
  } catch {
    return false;
  }
}

interface SumsFile {
  v: number;
  /** Only while it is being made: the last month that is in it. */
  upTo?: MonthId;
  months: Record<MonthId, HealthSums>;
}
interface PlacesFile {
  v: number;
  upTo?: MonthId;
  places: Place[];
  last: Extract<Note, { k: 'move' }> | null;
}

export class SideFiles {
  /** Files that could not be read. They are never written; the repair from the Drive copy puts them right. */
  readonly damaged = new Set<string>();

  constructor(
    private store: Store,
    private inbox: Inbox,
    private dayStart: () => number,
  ) {}

  private async read<T>(path: string, parse: (t: string) => T, none: T): Promise<T> {
    const text = await this.store.readText(path);
    if (text == null) return none;
    try {
      const v = parse(text);
      this.damaged.delete(path);
      return v;
    } catch (e) {
      this.damaged.add(path);
      throw e;
    }
  }
  health(m: MonthId): Promise<HealthMonth> {
    return this.read(healthPath(m), parseHealth, {});
  }
  visits(m: MonthId): Promise<Visit[]> {
    return this.read(placesPath(m), parseVisits, []);
  }

  private async summary<T extends { v: number }>(path: string): Promise<T | null> {
    try {
      const v = JSON.parse((await this.store.readText(path)) ?? 'null') as T | null;
      return v?.v === VERSION ? v : null;
    } catch {
      return null;
    }
  }
  /**
   * A summary made again from the files, month by month. How far it is gets noted now and then, so that closing the
   * app in between costs only the last few years. Looking for each month's file is far less than listing every day.
   */
  private async build<T extends { v: number; upTo?: MonthId }>(
    path: string,
    fileOf: (m: MonthId) => string,
    none: T,
    add: (all: T, m: MonthId) => Promise<void>,
  ): Promise<T> {
    const had = await this.summary<T>(path);
    if (had && !had.upTo) return had;
    const all = had ?? none;
    const end = addMonths(monthOf(new Date().toISOString().slice(0, 10)), 1);
    for (let m = all.upTo ? addMonths(all.upTo, 1) : FIRST, n = 1; m <= end; m = addMonths(m, 1)) {
      if (!this.store.exists(fileOf(m))) continue;
      await add(all, m);
      all.upTo = m;
      if (n++ % NOTED === 0) await this.store.writeText(path, JSON.stringify(all));
    }
    delete all.upTo;
    await this.store.writeText(path, JSON.stringify(all));
    return all;
  }

  /** Each month's averages. Made again from the files when it is missing. */
  async sums(): Promise<Record<MonthId, HealthSums>> {
    const none: SumsFile = { v: VERSION, months: {} };
    const all = await this.build(HEALTH_SUMS, healthPath, none, async (to, m) => {
      to.months[m] = sumsOf(await this.health(m).catch(() => ({})));
    });
    return all.months;
  }

  /** The one short list the map reads. */
  async places(): Promise<PlacesFile> {
    const none: PlacesFile = { v: VERSION, places: [], last: null };
    return this.build(PLACES, placesPath, none, async (to, m) =>
      addVisits(to.places, m, await this.visits(m).catch(() => []), this.dayStart()),
    );
  }

  /** Puts everything that waits into its month. Returns the months that changed. */
  async takeIn(): Promise<{ health: MonthId[]; places: MonthId[] }> {
    const done = { health: await this.takeHealth(), places: await this.takePlaces() };
    return done;
  }

  private async takeHealth(): Promise<MonthId[]> {
    const changed = new Set<MonthId>();
    for (const item of await this.inbox.health()) {
      const made = new Date(item.at);
      const day: ISODate = `${made.getFullYear()}-${String(made.getMonth() + 1).padStart(2, '0')}-${String(made.getDate()).padStart(2, '0')}`;
      const got = readHealth(item.text, day);
      for (const m of new Set(Object.keys(got).map(monthOf))) {
        const had = await this.health(m);
        const next = withHealth(had, Object.fromEntries(Object.entries(got).filter(([d]) => monthOf(d) === m)));
        const text = serializeHealth(m, next);
        if (text === serializeHealth(m, had)) continue;
        // First the summary's month goes, so that being closed in between makes it anew from the files.
        const sums = await this.sums();
        await this.store.remove(HEALTH_SUMS);
        await this.store.writeText(healthPath(m), text);
        await this.store.writeText(HEALTH_SUMS, JSON.stringify({ v: VERSION, months: { ...sums, [m]: sumsOf(next) } }));
        changed.add(m);
      }
      await this.inbox.done(item.name);
    }
    return [...changed];
  }

  private async takePlaces(): Promise<MonthId[]> {
    const waiting = await this.inbox.places();
    if (!waiting.length) return [];
    const start = this.dayStart();
    const file = await this.places();
    const notes = waiting.flatMap((w) => readNotes(w.text));
    const changed = new Set<MonthId>();
    if (notes.length) {
      const fileOf = (v: Visit) => monthOf(dayOf(v.at, v.off, start));
      const times = notes.flatMap((n) => (n.k === 'move' ? [n.t] : [n.a, n.d].filter((x): x is number => x != null)));
      if (file.last) times.push(file.last.t);
      const touched: MonthId[] = [];
      const first = before(monthOf(dayOf(Math.min(...times), notes[0].o, start)));
      const end = monthOf(dayOf(Math.max(...times), notes[0].o, start));
      for (let m = first; m <= end && touched.length < 240; m = addMonths(m, 1)) touched.push(m);
      const had = new Map<MonthId, Visit[]>();
      for (const m of touched) had.set(m, await this.visits(m));
      const { visits, last } = takeNotes([...had.values()].flat(), file.places, notes, file.last);
      let { places } = file;
      const months = new Map<MonthId, Visit[]>();
      for (const v of visits) months.set(fileOf(v), [...(months.get(fileOf(v)) ?? []), v]);
      const put = touched.filter(
        (m) => serializeVisits(m, months.get(m) ?? []) !== serializeVisits(m, had.get(m) ?? []),
      );
      if (put.length) await this.store.remove(PLACES);
      for (const m of put) await this.store.writeText(placesPath(m), serializeVisits(m, months.get(m) ?? []));
      for (const m of new Set(put.flatMap((x) => [x, addMonths(x, 1)]))) {
        places = withMonth(places, m, [...(months.get(before(m)) ?? []), ...(months.get(m) ?? [])], start);
        changed.add(m);
      }
      await this.store.writeText(PLACES, JSON.stringify({ v: VERSION, places, last } satisfies PlacesFile));
    }
    for (const w of waiting) await this.inbox.done(w.name);
    return [...changed];
  }
}
