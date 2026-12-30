import { Directory, File, Paths } from 'expo-file-system';
import { AppState } from 'react-native';
import { create } from 'zustand';

import type { HealthMonth, HealthSums } from '../domain/health';
import type { Place, Visit } from '../domain/places';
import type { MonthId } from '../domain/types';
import { logError } from '../storage/error-log';
import { SideFiles, type Inbox } from '../storage/side';
import { journalStore, onReload, useJournal } from './journal';

/** Where Clearline puts what it was told: Health from the shortcut, and what its recorder wrote down. */
class FileInbox implements Inbox {
  private dir = new Directory(Paths.document, 'Inbox');
  private sizes = new Map<string, number>();
  private files(start: string): File[] {
    if (!this.dir.exists) return [];
    return this.dir
      .list()
      .filter((f): f is File => f instanceof File && f.name.startsWith(start))
      .sort((a, b) => (a.name < b.name ? -1 : 1));
  }
  private async text(f: File): Promise<string> {
    this.sizes.set(f.name, f.size);
    return f.text();
  }
  async health() {
    return Promise.all(
      this.files('health-').map(async (f) => ({
        name: f.name,
        at: Number(/\d+/.exec(f.name)?.[0]),
        text: await this.text(f),
      })),
    );
  }
  async places() {
    const live = new File(this.dir, 'places.jsonl');
    // The recorder starts a new file with its next line.
    if (live.exists) await live.move(new File(this.dir, `places-${Date.now()}.jsonl`));
    return Promise.all(this.files('places-').map(async (f) => ({ name: f.name, text: await this.text(f) })));
  }
  async done(name: string) {
    const f = new File(this.dir, name);
    // A line that came in just as it was moved: it is taken in once more, which changes nothing else.
    if (f.exists && f.size === this.sizes.get(name)) f.delete();
  }
}

let files: SideFiles | null = null;
const side = () =>
  (files ??= new SideFiles(journalStore(), new FileInbox(), () => useJournal.getState().settings.dayStartHour));
export const sideDamaged = () => [...side().damaged];

interface SideState {
  health: Record<MonthId, HealthMonth>;
  visits: Record<MonthId, Visit[]>;
  sums: Record<MonthId, HealthSums> | null;
  places: Place[] | null;
}
const nothing: SideState = { health: {}, visits: {}, sums: null, places: null };
/** Health and places, read only by the pages that show them. */
export const useSide = create<SideState>()(() => nothing);

/** One after another: reading while something is taken in would show half of it. */
let queue: Promise<unknown> = Promise.resolve();
function run<T>(work: () => Promise<T>): Promise<T | undefined> {
  const next = queue.then(work).catch((e: unknown) => {
    logError(e, 'background');
    return undefined;
  });
  queue = next;
  return next;
}

export function needSide(months: MonthId[]): Promise<unknown> {
  return run(async () => {
    const s = useSide.getState();
    const health = { ...s.health };
    const visits = { ...s.visits };
    for (const m of months) {
      health[m] ??= await side()
        .health(m)
        .catch(() => ({}));
      visits[m] ??= await side()
        .visits(m)
        .catch(() => []);
    }
    useSide.setState({ health, visits });
  });
}
export const needSums = () => run(async () => useSide.setState({ sums: await side().sums() }));
export const needPlaces = () => run(async () => useSide.setState({ places: (await side().places()).places }));

/** Takes in what waits. With nothing there it looks into one small folder and is done. */
export function takeIn(): Promise<unknown> {
  return run(async () => {
    const { health, places } = await side().takeIn();
    const s = useSide.getState();
    const without = <T>(r: Record<MonthId, T>, gone: MonthId[]) =>
      Object.fromEntries(Object.entries(r).filter(([m]) => !gone.includes(m)));
    if (health.length) {
      const next = { ...s.health };
      for (const m of health) next[m] = await side().health(m);
      useSide.setState({ health: next, sums: s.sums && (await side().sums()) });
    }
    if (places.length)
      useSide.setState({ visits: without(s.visits, places), places: s.places && (await side().places()).places });
  });
}

export function startSide(): () => void {
  void takeIn();
  const sub = AppState.addEventListener('change', (s) => {
    if (s === 'active') void takeIn();
  });
  // Files came from elsewhere (a restore): whatever was read before is read again when it is next shown.
  const off = onReload(() => useSide.setState(nothing));
  return () => {
    sub.remove();
    off();
  };
}
