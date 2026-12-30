/** The store on top of the summaries: an older day is whole before it can be changed, and nothing is lost on the way. */
const mockDisk = new Map<string, { text: string; modified: number }>();
let mockReads: string[] = [];
let mockClock = 1;
jest.mock('../src/storage/file-store', () => ({
  FileStore: class {
    async list(folder = '') {
      return [...mockDisk]
        .filter(([p]) => (folder ? p.startsWith(`${folder}/`) : !p.startsWith('.')))
        .map(([path, f]) => ({ path, modified: f.modified, size: f.text.length }));
    }
    async readText(path: string) {
      mockReads.push(path);
      return mockDisk.get(path)?.text ?? null;
    }
    async writeText(path: string, text: string) {
      mockDisk.set(path, { text, modified: mockClock++ });
    }
    async remove(path: string) {
      mockDisk.delete(path);
    }
    exists(path: string) {
      return mockDisk.has(path);
    }
  },
}));
jest.mock('expo-file-system', () => ({ Paths: { cache: '/cache' }, File: class {} }));
let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `${(mockUuid++).toString(16).padStart(8, '0')}-0000` }));

import { addDays, addMonths, monthOf } from '../src/domain/dates';
import { currentRun } from '../src/domain/lines';
import { emptyDay, emptyMonth } from '../src/domain/types';
import { parseDay, serializeDay } from '../src/format/day';
import { serializeMonth } from '../src/format/month';
import { dayPath, monthPath } from '../src/format/paths';
import { flushWrites, isWhole, settleNow, useJournal } from '../src/state/journal';

const s = () => useJournal.getState();
const put = (path: string, text: string) => mockDisk.set(path, { text, modified: mockClock++ });
let today = '';
let old = '';
beforeEach(async () => {
  mockDisk.clear();
  await s().reload();
  today = s().today;
  old = `${addMonths(monthOf(today), -5)}-10`;
  for (let d = addDays(today, -400); d <= today; d = addDays(d, 1))
    put(dayPath(d), serializeDay({ ...emptyDay(d), title: `Day ${d}`, writing: `Words ${d}`, feeling: 7 }));
  put(monthPath(monthOf(old)), serializeMonth({ ...emptyMonth(monthOf(old)), highlight: 'The lake' }));
  await s().reload();
  mockReads = [];
});

it('opens with this month and the last only, and still knows the whole streak', async () => {
  await s().reload(false);
  expect(Object.keys(s().days).every((d) => monthOf(d) >= addMonths(monthOf(today), -1))).toBe(true);
  expect(mockReads.filter((p) => /^\d{4}\//.test(p)).length).toBeLessThan(63);
  expect(currentRun(s().lines, today)).toBe(401);
  expect(s().days[old]).toBeUndefined();
  expect(isWhole(s(), old)).toBe(false);
});

it('a change to an older day not read yet keeps everything it had', async () => {
  s().updateDay(old, (d) => void (d.feeling = 3));
  await s().need(old);
  await flushWrites();
  const d = parseDay(mockDisk.get(dayPath(old))!.text, old);
  expect([d.title, d.writing, d.feeling]).toEqual([`Day ${old}`, `Words ${old}`, 3]);
  s().updateMonth(monthOf(old), (m) => void (m.highlight += ' at dawn'));
  await settleNow();
  expect(mockDisk.get(monthPath(monthOf(old)))!.text).toContain('The lake');
  await s().reload(false);
  await s().need(old);
  expect(s().days[old].feeling).toBe(3);
  expect(s().months[monthOf(old)].highlight).toBe('The lake at dawn');
});

it('a year being read never brings back what an edit has just changed', async () => {
  const reading = s().need(old);
  s().updateDay(old, (d) => void (d.title = 'New'));
  await reading;
  await s().need(old);
  await flushWrites();
  expect(s().days[old].title).toBe('New');
  expect(parseDay(mockDisk.get(dayPath(old))!.text, old).writing).toBe(`Words ${old}`);
});

it('an older day that is damaged is shown as entered since, and comes back whole', async () => {
  const good = mockDisk.get(dayPath(old))!.text;
  put(dayPath(old), '{"cut');
  await s().reload();
  expect(s().unreadable).toEqual([dayPath(old)]);
  s().updateDay(old, (d) => void (d.writing = 'Meanwhile'));
  await s().need(old);
  await flushWrites();
  expect(mockDisk.get(dayPath(old))!.text).toBe('{"cut');
  await s().reload(false);
  await s().need(old);
  expect(s().days[old].writing).toBe('Meanwhile');
  put(dayPath(old), good);
  await s().reload(false);
  await s().need(old);
  expect(s().days[old].writing).toBe(`Words ${old}\n\nMeanwhile`);
  expect(s().unreadable).toEqual([]);
});
