/** Health and places: what is handed over, taken in once, into files of their own. */
import { averageOf, healthLine, parseHealth, readHealth, readNumber, serializeHealth } from '../src/domain/health';
import { countDays, daysAt, parseVisits, type Note } from '../src/domain/places';
import { SideFiles, sideReadable, type Inbox } from '../src/storage/side';
import type { Store } from '../src/storage/store';
import { unitOf } from '../src/sync/units';

jest.mock('expo-file-system', () => ({ Paths: {}, File: class {}, Directory: class {} }));

class Phone implements Inbox {
  files = new Map<string, string>();
  box = new Map<string, { at: number; text: string }>();
  writes: string[] = [];
  reads = 0;
  store = {
    list: async () =>
      [...this.files.keys()].filter((p) => !p.startsWith('.')).map((path) => ({ path, modified: 1, size: 1 })),
    readText: async (p: string) => (this.reads++, this.files.get(p) ?? null),
    writeText: async (p: string, t: string) => void (this.files.set(p, t), this.writes.push(p)),
    remove: async (p: string) => void this.files.delete(p),
    exists: (p: string) => this.files.has(p),
  } as unknown as Store;
  side = new SideFiles(this.store, this, () => 4);
  keep = false;
  private named(kind: string) {
    return [...this.box].filter(([n]) => n.startsWith(kind)).map(([name, x]) => ({ name, ...x }));
  }
  health = async () => this.named('health');
  places = async () => this.named('places');
  done = async (n: string) => void (this.keep || this.box.delete(n));
}

const day = (label: string, date: string, value: string, unit = '') =>
  `day\t${label}\t${date} 00:00:00 +0100\t${date} 23:59:59 +0100\t${value}\t${unit}`;
const sleep = (from: string, to: string, stage: string) =>
  `sample\tSleep\t${from}:00 +0100\t${to}:00 +0100\t${stage}\t`;
const noon = (d: string) => new Date(`${d}T12:00:00`).getTime();

test('numbers in English and in German', () => {
  expect(readNumber('1234.5')).toBe(1234.5);
  expect(readNumber('8,123', true)).toBe(8123);
  expect(readNumber('8.123', true)).toBe(8123);
  expect(readNumber('62,5')).toBe(62.5);
  expect(readNumber('1.234,5')).toBe(1234.5);
  expect(readNumber('41.234')).toBe(41.234);
  expect(readNumber('8123.0', true)).toBe(8123);
  expect(readNumber('none')).toBeNull();
});

describe('health', () => {
  const text = [
    day('Steps', '2026-12-29', '8,123', 'count'),
    day('Steps', '2026-12-30', '900', 'count'), // today is not over
    day('Steps', '2026-12-22', '4000', 'count'), // cut off by the window
    day('Exercise Time', '2026-12-29', '0.5', 'hr'),
    day('Weight', '2026-12-28', '71,45', 'kg'),
    day('Resting Heart Rate', '2026-12-29', '', ''),
    // A night by the watch, and the phone's word for the same night.
    sleep('2026-12-28 23:10', '2026-12-29 03:00', 'Core'),
    sleep('2026-12-29 03:00', '2026-12-29 03:20', 'Awake'),
    sleep('2026-12-29 03:20', '2026-12-29 06:40', 'REM'),
    sleep('2026-12-28 23:30', '2026-12-29 06:30', 'Asleep'),
    sleep('2026-12-28 22:50', '2026-12-29 07:00', 'In Bed'),
    sleep('2026-12-29 14:00', '2026-12-29 14:30', 'Core'),
    'nonsense',
  ].join('\n');

  test('one value a day, the night on the day it ended, nothing for what is missing', () => {
    const got = readHealth(text, '2026-12-30');
    expect(Object.keys(got).sort()).toEqual(['2026-12-28', '2026-12-29']);
    expect(got['2026-12-29']).toEqual({
      steps: 8123,
      exercise: 30,
      sleep: { minutes: 480, bed: '23:10', wake: '06:40' },
    });
    expect(got['2026-12-28']).toEqual({ weight: 71.5 });
    expect(healthLine(got['2026-12-29'])).toBe('8 h asleep · 8,123 steps · 30 min exercise');
    expect(healthLine(undefined)).toBe('');
  });

  test('taken in twice, it is there once, and the file goes to Drive with its month', async () => {
    const p = new Phone();
    p.keep = true;
    p.box.set('health-1', { at: noon('2026-12-30'), text });
    expect((await p.side.takeIn()).health).toEqual(['2026-12']);
    const file = p.files.get('2026/2026-12/health.json')!;
    const writes = p.writes.length;
    expect((await p.side.takeIn()).health).toEqual([]);
    expect(p.files.get('2026/2026-12/health.json')).toBe(file);
    expect(p.writes.length).toBe(writes);
    expect(serializeHealth('2026-12', parseHealth(file))).toBe(file);
    expect(unitOf('2026/2026-12/health.json', '2026-11')).toBe('2026/2026-12/health.json');
    expect(unitOf('2026/2026-12/health.json', '2026-12')).toBe('2026-12');
    expect(averageOf(Object.values(await p.side.sums()), 'steps')).toBe(8123);
  });

  test('a later reading counts, and one that is missing takes nothing away', async () => {
    const p = new Phone();
    p.box.set('health-1', { at: noon('2026-12-30'), text });
    await p.side.takeIn();
    p.box.set('health-2', { at: noon('2026-12-31'), text: day('Steps', '2026-12-29', '9000', 'count') });
    await p.side.takeIn();
    const d = (await p.side.health('2026-12'))['2026-12-29'];
    expect(d.steps).toBe(9000);
    expect(d.sleep?.minutes).toBe(480);
    expect(p.box.size).toBe(0);
  });

  test('a damaged file is never written over, and what came waits', async () => {
    const p = new Phone();
    p.files.set('2026/2026-12/health.json', '{"days": {"2026-1');
    p.box.set('health-1', { at: noon('2026-12-30'), text });
    await expect(p.side.takeIn()).rejects.toThrow();
    expect(p.files.get('2026/2026-12/health.json')).toBe('{"days": {"2026-1');
    expect(p.box.size).toBe(1);
    expect([...p.side.damaged]).toEqual(['2026/2026-12/health.json']);
    expect(sideReadable('2026/2026-12/health.json', '{')).toBe(false);
    expect(sideReadable('2026/2026-12/2026-12-01.json', '{')).toBeNull();
  });
});

describe('places', () => {
  const at = (s: string) => Date.parse(`${s}:00+01:00`) / 1000;
  const HOME = { la: 50.11, lo: 8.68 };
  const LIB = { la: 50.13, lo: 8.7 };
  const where = { o: 60, z: 'Europe/Berlin' };
  const visit = (a: string, d: string | null, p: { la: number; lo: number }): Note => ({
    k: 'visit',
    a: at(a),
    d: d ? at(d) : null,
    ...p,
    ...where,
  });
  const move = (t: string, p: { la: number; lo: number }): Note => ({ k: 'move', t: at(t), ...p, ...where });
  const put = (p: Phone, name: string, notes: Note[]) =>
    p.box.set(`places-${name}`, { at: 0, text: `${notes.map((n) => JSON.stringify(n)).join('\n')}\n{"k":"mo` });

  test('arriving and leaving are one visit, two visits to a spot are one place', async () => {
    const p = new Phone();
    put(p, '1', [visit('2026-12-29T09:00', null, LIB)]);
    await p.side.takeIn();
    expect(parseVisits(p.files.get('2026/2026-12/places.json')!)[0].to).toBeNull();
    put(p, '2', [
      visit('2026-12-29T09:00', '2026-12-29T17:00', { la: LIB.la + 0.0002, lo: LIB.lo }),
      visit('2026-12-29T18:00', '2026-12-30T08:30', HOME),
      visit('2026-12-30T09:00', '2026-12-30T12:00', LIB),
    ]);
    await p.side.takeIn();
    const v = await p.side.visits('2026-12');
    expect(v).toHaveLength(3);
    expect(v[0].place).toBe(v[2].place);
    const { places } = await p.side.places();
    expect(places).toHaveLength(2);
    expect(places.map((x) => daysAt(x))).toEqual([
      ['2026-12-30', '2026-12-29'],
      ['2026-12-30', '2026-12-29'],
    ]);
  });

  test('the same notes again change nothing', async () => {
    const p = new Phone();
    p.keep = true;
    put(p, '1', [
      visit('2026-12-29T09:00', '2026-12-29T17:00', LIB),
      move('2026-12-29T18:00', HOME),
      move('2026-12-29T20:00', LIB),
    ]);
    await p.side.takeIn();
    const file = p.files.get('2026/2026-12/places.json');
    await p.side.takeIn();
    expect(p.files.get('2026/2026-12/places.json')).toBe(file);
  });

  test('without visits, the time between two moves is a stay; a visit for the same time takes its place', async () => {
    const p = new Phone();
    put(p, '1', [move('2026-12-29T09:00', LIB), move('2026-12-29T09:10', HOME)]);
    await p.side.takeIn();
    expect(await p.side.visits('2026-12')).toHaveLength(0);
    put(p, '2', [move('2026-12-29T13:00', LIB)]);
    await p.side.takeIn();
    let v = await p.side.visits('2026-12');
    expect(v).toMatchObject([{ rough: true, at: at('2026-12-29T09:10'), to: at('2026-12-29T13:00') }]);
    put(p, '3', [visit('2026-12-29T09:15', '2026-12-29T12:55', HOME)]);
    await p.side.takeIn();
    v = await p.side.visits('2026-12');
    expect(v).toHaveLength(1);
    expect(v[0].rough).toBeUndefined();
  });

  test('a stay over the end of the year is in both months, also when the list is made again', async () => {
    const p = new Phone();
    put(p, '1', [visit('2026-12-31T20:00', '2027-01-02T10:00', HOME)]);
    await p.side.takeIn();
    const list = (await p.side.places()).places;
    expect(daysAt(list[0])).toEqual(['2027-01-02', '2027-01-01', '2026-12-31']);
    expect(countDays(list[0])).toBe(3);
    p.files.delete('.index/places.json');
    expect((await p.side.places()).places).toEqual(list);
  });

  test('closed again and again while the lists are made anew, they come out the same', async () => {
    const p = new Phone();
    for (let y = 2007; y < 2027; y++)
      for (let m = 1; m <= 12; m++) {
        const mm = `${y}-${String(m).padStart(2, '0')}`;
        put(p, mm, [visit(`${mm}-10T09:00`, `${mm}-10T17:00`, m % 2 ? LIB : HOME)]);
        await p.side.takeIn();
        p.files.set(`${y}/${mm}/health.json`, serializeHealth(mm, { [`${mm}-10`]: { steps: y + m } }));
      }
    const lists = async (s: SideFiles) => [(await s.places()).places, await s.sums()];
    const whole = await lists(p.side);
    p.files.delete('.index/places.json');
    p.files.delete('.index/health.json');
    let left = 0;
    const store = {
      ...p.store,
      readText: async (f: string) => {
        if (left-- <= 0) return new Promise<null>(() => undefined);
        return p.store.readText(f);
      },
    } as unknown as Store;
    let again: unknown;
    for (let n = 0; n < 40 && !again; n++) {
      left = 75;
      const s = new SideFiles(store, p, () => 4);
      const real = p.files.size;
      again = await Promise.race([lists(s), new Promise((r) => setTimeout(r, 60))]);
      expect(p.files.size).toBeGreaterThanOrEqual(real);
    }
    expect(again).toEqual(whole);
  });

  test('after fifty years, one more visit reads as many files as after one', async () => {
    const reads: number[] = [];
    for (const years of [1, 50]) {
      const p = new Phone();
      for (let y = 2027 - years; y < 2027; y++)
        for (let m = 1; m <= 12; m++) {
          const mm = `${y}-${String(m).padStart(2, '0')}`;
          put(p, `${mm}`, [visit(`${mm}-10T09:00`, `${mm}-10T17:00`, m % 2 ? LIB : HOME)]);
          await p.side.takeIn();
        }
      p.reads = 0;
      put(p, 'new', [visit('2026-12-29T09:00', '2026-12-29T17:00', LIB)]);
      await p.side.takeIn();
      reads.push(p.reads);
    }
    expect(reads[1]).toBe(reads[0]);
  });
});
