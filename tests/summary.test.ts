/** The summaries, over fifty invented years: the same work every day as after one, and never wrong. */
import { newAchievements, hobbyTotals } from '../src/domain/achievements';
import { addDays, addMonths, monthOf } from '../src/domain/dates';
import { isFilled, lineLookup, linesOf } from '../src/domain/lines';
import { monthsFromShorts } from '../src/domain/shorts';
import {
  emptyBank,
  emptyDay,
  emptyMonth,
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  type DayEntry,
  type MonthRecord,
} from '../src/domain/types';
import { serializeDay } from '../src/format/day';
import { serializeMonth } from '../src/format/month';
import { dayPath, monthPath } from '../src/format/paths';
import { INDEX, Summaries } from '../src/storage/summary';
import type { Store } from '../src/storage/store';

jest.mock('expo-file-system', () => ({ Paths: {}, File: class {} }));

class Memory {
  files = new Map<string, string>();
  log: string[] = [];
  stopAt = Infinity;
  async list(folder = '') {
    this.log.push(`list ${folder}`);
    return [...this.files.keys()]
      .filter((p) => (folder ? p.startsWith(`${folder}/`) : !p.startsWith('.')))
      .map((path) => ({ path, modified: 1, size: 1 }));
  }
  async readText(p: string) {
    this.log.push(`read ${p}`);
    return this.files.get(p) ?? null;
  }
  async writeText(p: string, t: string) {
    if (--this.stopAt < 0) throw new Error('The app was closed');
    this.log.push(`write ${p}`);
    this.files.set(p, t);
  }
  async remove(p: string) {
    this.files.delete(p);
  }
  exists(p: string) {
    return this.files.has(p);
  }
}

let seed = 11;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const bank = emptyBank();
for (const c of GOAL_CATEGORIES)
  for (const n of [0, 1])
    bank.goals[c].push({ id: `${c}${n}`, text: `${c} ${n}`, added: '2026-01-01', retired: false });
for (const c of HOBBY_CATEGORIES)
  for (const n of [0, 1])
    bank.hobbies[c].push({ id: `${c}${n}`, text: `${c} ${n}`, added: '2026-01-01', retired: false });

function journal(from: string, today: string) {
  const m = new Memory();
  const days: Record<string, DayEntry> = {};
  const months = new Map<string, MonthRecord>();
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const month = monthOf(d);
    if (!months.has(month)) {
      const pick = (c: string) => {
        const n = Math.floor(rnd() * 2);
        return { text: `${c} ${n}`, bankId: `${c}${n}` };
      };
      const rec = emptyMonth(month);
      rec.setup = {
        goals: Object.fromEntries(GOAL_CATEGORIES.map((c) => [c, pick(c)])),
        hobbies: Object.fromEntries(HOBBY_CATEGORIES.map((c) => [c, pick(c)])),
        priority: 'health',
        priorityKind: 'build',
        skill: 'creative',
        weeklyChecks: { check_1: 'A', check_2: 'B', check_3: 'C' },
        outlook: '',
        extremeThing: 'Run',
      } as unknown as MonthRecord['setup'];
      months.set(month, rec);
      m.files.set(monthPath(month), serializeMonth(rec));
    }
    const e = emptyDay(d);
    e.title = `Day ${d}`;
    if (rnd() < 0.5) e.writing = `Words of ${d}`;
    for (const c of GOAL_CATEGORIES) e.goals[c] = rnd() < 0.85;
    for (const c of HOBBY_CATEGORIES) e.hobbies[c] = rnd() < 0.7;
    days[d] = e;
    m.files.set(dayPath(d), serializeDay(e));
  }
  return { m, store: m as unknown as Store, days, months };
}

const TODAY = '2076-12-30';
const long = journal('2026-12-01', TODAY);
const short = journal('2075-12-01', TODAY);

const cost = async (j: typeof long, today: string) => {
  await new Summaries(j.store).open(TODAY);
  j.m.log = [];
  const s = new Summaries(j.store);
  await s.open(today);
  return [...j.m.log];
};

it('opening reads one file after fifty years, as after one', async () => {
  expect(await cost(long, TODAY)).toEqual([`read ${INDEX}/all.json`, `read ${INDEX}/changing.json`]);
  expect(await cost(short, TODAY)).toEqual(await cost(long, TODAY));
  const kb = long.m.files.get(`${INDEX}/all.json`)!.length / 1024;
  console.log(
    `all.json ${Math.round(kb)} KB, a year ${Math.round(long.m.files.get(`${INDEX}/2050.json`)!.length / 1024)} KB`,
  );
});

it('a new month adds one month, whatever came before', async () => {
  const s = new Summaries(long.store);
  await s.open(TODAY);
  long.m.log = [];
  await s.open('2077-01-01');
  const touched = long.m.log.filter((l) => !l.includes(INDEX));
  expect(touched.every((l) => l.includes('2076-11'))).toBe(true);
  expect(touched.length).toBeLessThan(33);
  expect(s.all.through).toBe('2076-11');
});

it('holds the same as the days themselves', async () => {
  const s = new Summaries(long.store);
  await s.open('2077-01-01');
  const covered = Object.values(long.days).filter((d) => monthOf(d.date) <= s.all.through);
  expect(s.all.lines).toEqual(linesOf(covered));
  const last = [...long.months].filter(([m]) => m <= s.all.through);
  const months = new Map(last);
  const brief = new Map(Object.entries(monthsFromShorts(s.all.shorts, bank)));
  const day = lineLookup(s.all.lines);
  const today = '2076-11-30';
  expect([...hobbyTotals(brief, day, today)]).toEqual([...hobbyTotals(months, (d) => long.days[d], today)]);
  expect(newAchievements(brief, day, today, [])).toEqual(newAchievements(months, (d) => long.days[d], today, []));
  const y = await s.year('2050');
  expect(y.days).toEqual(Object.values(long.days).filter((d) => d.date.startsWith('2050')));
  expect(y.months.length).toBe(12);
});

const edit = async (s: Summaries, date: string, title: string) => {
  await s.before(monthOf(date));
  short.m.files.set(dayPath(date), serializeDay({ ...short.days[date], title }));
};
const titleOf = async (s: Summaries, date: string) =>
  (await s.year(date.slice(0, 4))).days.find((d) => d.date === date)?.title;

it('an old day that is changed changes its own month only', async () => {
  const s = new Summaries(short.store);
  await s.open(TODAY);
  short.m.log = [];
  await edit(s, '2076-03-05', 'Changed');
  await s.settle();
  expect(await titleOf(s, '2076-03-05')).toBe('Changed');
  expect(short.m.log.filter((l) => /read 20\d\d\//.test(l)).every((l) => l.includes('2076-03'))).toBe(true);
  // A day of this month needs no summary at all.
  short.m.log = [];
  await s.before('2076-12');
  await s.settle();
  expect(short.m.log).toEqual([]);
});

it('closed at any moment of a change, the next start puts it right', async () => {
  for (let stop = 0; stop < 5; stop++) {
    const s = new Summaries(short.store);
    await s.open(TODAY);
    const title = `Stopped at ${stop}`;
    short.m.stopAt = stop + 1; // the mark itself is written before the file is touched
    await edit(s, '2076-04-06', title);
    await s.settle().catch(() => undefined);
    short.m.stopAt = Infinity;
    const next = new Summaries(short.store);
    await next.open(TODAY);
    expect(await titleOf(next, '2076-04-06')).toBe(title);
    expect(short.m.files.has(`${INDEX}/changing.json`)).toBe(false);
  }
});

it.each(['all.json', '2076.json', 'on-05.json'])('makes itself again when %s is lost or damaged', async (name) => {
  for (const broken of [null, '', '{"v":1,"da']) {
    const before = new Summaries(short.store);
    await before.open(TODAY);
    const y = await before.year('2076');
    const o = await before.onThisDay('2077-05-07');
    expect(o.map((d) => d.date)).toEqual(['2076-05-07']);
    if (broken == null) short.m.files.delete(`${INDEX}/${name}`);
    else short.m.files.set(`${INDEX}/${name}`, broken);
    const s = new Summaries(short.store);
    expect(await s.open(TODAY)).toEqual(before.all);
    expect(await s.year('2076')).toEqual(y);
    expect(await s.onThisDay('2077-05-07')).toEqual(o);
  }
});

it('a day that cannot be read is tried again at every start until it can', async () => {
  const s = new Summaries(short.store);
  await s.open(TODAY);
  const good = short.m.files.get(dayPath('2076-05-07'))!;
  await s.before('2076-05');
  short.m.files.set(dayPath('2076-05-07'), '{"cut');
  await s.settle();
  expect(s.all.unreadable).toEqual([dayPath('2076-05-07')]);
  // The day still counts for the streak.
  expect(isFilled(s.all.lines, '2076-05-07')).toBe(true);
  short.m.files.set(dayPath('2076-05-07'), good);
  const next = new Summaries(short.store);
  await next.open(TODAY);
  expect(next.all.unreadable).toEqual([]);
  expect(await titleOf(next, '2076-05-07')).toBe('Day 2076-05-07');
  expect(addMonths(next.all.through, 2)).toBe('2076-12');
});

it('“On this day” reads one file, however many years there are', async () => {
  const s = new Summaries(long.store);
  await s.open('2077-01-01');
  long.m.log = [];
  const found = await s.onThisDay('2077-03-04');
  expect(found.length).toBe(50);
  expect(found[0]).toEqual({ date: '2076-03-04', title: 'Day 2076-03-04', feeling: null });
  expect(long.m.log).toEqual([`read ${INDEX}/on-03.json`]);
});

it('a change made while the summaries are being written is not forgotten', async () => {
  const s = new Summaries(short.store);
  await s.open(TODAY);
  await edit(s, '2076-06-08', 'First');
  const settling = s.settle();
  await edit(s, '2076-06-08', 'Second');
  await settling;
  await s.settle();
  expect(await titleOf(s, '2076-06-08')).toBe('Second');
  expect(short.m.files.has(`${INDEX}/changing.json`)).toBe(false);
});

it('“On this day” keeps 29 February to leap years', async () => {
  const s = new Summaries(long.store);
  await s.open('2077-01-01');
  expect((await s.onThisDay('2080-02-29')).map((d) => d.date.slice(0, 4)).slice(0, 2)).toEqual(['2076', '2072']);
  expect((await s.onThisDay('2077-02-28')).every((d) => d.date.endsWith('-02-28'))).toBe(true);
});

it('closed again and again during the very first start, it goes on where it was, with the same result', async () => {
  const j = journal('2070-05-03', TODAY);
  const wipe = () => [...j.m.files.keys()].filter((p) => p.startsWith(INDEX)).forEach((p) => j.m.files.delete(p));
  const made = () => new Map([...j.m.files].filter(([p]) => p.startsWith(INDEX)));
  await new Summaries(j.store).open(TODAY);
  const whole = made();
  for (const every of [3, 9, 16, 20]) {
    wipe();
    let read = 0;
    for (let start = 0; start < 60; start++) {
      j.m.stopAt = every + start;
      j.m.log = [];
      const ok = await new Summaries(j.store).open(TODAY).then(
        () => true,
        () => false,
      );
      read += j.m.log.filter((l) => l.startsWith('read 20')).length;
      if (ok) break;
    }
    j.m.stopAt = Infinity;
    expect(made()).toEqual(whole);
    // A year broken off is read again, never the whole journal again.
    if (every >= 16) expect(read).toBeLessThan(j.m.files.size * 2);
  }
});
