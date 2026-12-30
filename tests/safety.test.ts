/**
 * Nothing entered is ever lost: a damaged file is never written over, and commitments, outlook items, ideas and
 * misogis are known by an id that survives rewording, moving, carrying over and deleting.
 */
const mockDisk = new Map<string, { text: string; modified: number }>();
let mockClock = 1;
jest.mock('../src/storage/file-store', () => ({
  FileStore: class {
    async list(folder = '') {
      return [...mockDisk]
        .filter(([p]) => (folder ? p.startsWith(`${folder}/`) : !p.startsWith('.')))
        .map(([path, f]) => ({ path, modified: f.modified, size: f.text.length }));
    }
    async readText(path: string) {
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
jest.mock('expo-file-system', () => ({
  Paths: { cache: '/cache' },
  File: class {
    exists = false;
    create() {}
    async write() {}
    async text() {
      return '{}';
    }
  },
}));
let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `${(mockUuid++).toString(16).padStart(8, '0')}-0000` }));

import { emptyDay, emptyMonth, type MonthSetup } from '../src/domain/types';
import { carryIds, idOfText, reworded } from '../src/domain/ids';
import { parseDay, serializeDay } from '../src/format/day';
import { parseMonth, serializeMonth } from '../src/format/month';
import { BANK, dayPath, monthPath, SETTINGS } from '../src/format/paths';
import { serializeSettings } from '../src/format/records';
import { BACKUP } from '../src/storage/backup';
import { heldPath } from '../src/storage/held';
import { flushWrites, onLocalWrite, useJournal } from '../src/state/journal';

const DAY = '2026-11-20';
const put = (path: string, text: string) => mockDisk.set(path, { text, modified: mockClock++ });
const s = () => useJournal.getState();
const fourGoals = (id: string, text: string): MonthSetup => {
  const x = { text: 'Other', bankId: 'zz' };
  return {
    goals: { health: { text, bankId: id }, wealth: x, wise: x, versatility: x },
    hobbies: { intellectual: x, physical: x, creative: x, social: x },
    priority: 'health',
    priorityKind: 'build',
    skill: 'creative',
    weeklyChecks: { check_1: '', check_2: '', check_3: '' },
    outlook: 'Finish the report\nCall the bank',
    extremeThing: '',
  };
};

beforeEach(async () => {
  mockDisk.clear();
  await s().reload();
});

describe('a damaged file', () => {
  const good = () => {
    const d = emptyDay(DAY);
    d.title = 'Snow at last';
    d.writing = 'We walked to the lake.';
    d.feeling = 8;
    d.goals.health = true;
    d.media = [{ kind: 'photo', path: 'media/a.jpg' }];
    return serializeDay(d);
  };

  it.each(['', '{"format": "journal-v2", "title": "Sno', '\u0000\u0000'])(
    'is never written over or handed on (%j)',
    async (broken) => {
      put(dayPath(DAY), broken);
      await s().reload();
      expect(s().unreadable).toEqual([dayPath(DAY)]);
      const seen: string[] = [];
      const stop = onLocalWrite((p) => seen.push(p));
      s().updateDay(DAY, (d) => void (d.writing = 'And hot soup.'));
      await flushWrites();
      stop();
      expect(mockDisk.get(dayPath(DAY))!.text).toBe(broken);
      expect(seen).toEqual([]);
      // Still shown after a restart, still without touching the file.
      await s().reload();
      expect(s().days[DAY].writing).toBe('And hot soup.');
      expect(mockDisk.get(dayPath(DAY))!.text).toBe(broken);
    },
  );

  it('comes back with everything that was entered meanwhile', async () => {
    put(dayPath(DAY), '{"broken');
    await s().reload();
    s().updateDay(DAY, (d) => {
      d.title = 'Soup';
      d.writing = 'And hot soup.';
      d.hobbies.social = true;
      d.media.push({ kind: 'photo', path: 'media/b.jpg' });
    });
    await flushWrites();
    put(dayPath(DAY), good());
    await s().reload();
    const d = s().days[DAY];
    expect(d.title).toBe('Snow at last');
    expect(d.writing).toBe('We walked to the lake.\n\nSoup\n\nAnd hot soup.');
    expect([d.feeling, d.goals.health, d.hobbies.social]).toEqual([8, true, true]);
    expect(d.media.map((m) => m.path)).toEqual(['media/a.jpg', 'media/b.jpg']);
    expect(mockDisk.has(heldPath(dayPath(DAY)))).toBe(false);
    // The same again changes nothing.
    const once = mockDisk.get(dayPath(DAY))!.text;
    await s().reload();
    expect(mockDisk.get(dayPath(DAY))!.text).toBe(once);
  });

  it('keeps what was entered when the damaged file is gone altogether', async () => {
    put(dayPath(DAY), '');
    await s().reload();
    s().updateDay(DAY, (d) => void (d.writing = 'And hot soup.'));
    await flushWrites();
    mockDisk.delete(dayPath(DAY));
    await s().reload();
    expect(s().days[DAY].writing).toBe('And hot soup.');
    expect(mockDisk.get(dayPath(DAY))!.text).toContain('And hot soup.');
  });

  it('an edit made while the journal is being read again is not undone', async () => {
    const reading = s().reload();
    await Promise.resolve();
    s().updateDay(DAY, (d) => void (d.writing = 'Typed just now'));
    await reading;
    expect(s().days[DAY].writing).toBe('Typed just now');
  });

  it('restored settings keep their own values over the defaults used meanwhile', async () => {
    put(SETTINGS, '');
    await s().reload();
    s().updateSettings((x) => void (x.reminders = [{ time: '21:00', on: true }]));
    await flushWrites();
    put(SETTINGS, serializeSettings({ ...s().settings, dayStartHour: 6, firstUse: '2026-01-01', reminders: [] }));
    await s().reload();
    expect(s().settings).toMatchObject({
      dayStartHour: 6,
      firstUse: '2026-01-01',
      reminders: [{ time: '21:00', on: true }],
    });
  });
});

describe('permanent ids', () => {
  it('a week and its days from before ids still belong together', () => {
    const month = parseMonth(
      JSON.stringify({ month: '2026-11', weeks: { '2026-W47': { priorities: [{ text: 'Send application' }] } } }),
      '2026-11',
    );
    const day = parseDay(JSON.stringify({ date: DAY, priorities_done: ['Send application'] }), DAY);
    expect(day.prioritiesDone[0].id).toBe(month.weeks['2026-W47'].priorities[0].id);
    expect(parseDay(serializeDay(day), DAY)).toEqual(day);
    // An older version still finds the words where it looks for them, and one it adds is read back.
    day.prioritiesDone[0].id = 'p_new';
    const file = JSON.parse(serializeDay(day));
    expect(file.priorities_done).toEqual(['Send application']);
    file.priorities_done.push('Water the plants');
    expect(parseDay(JSON.stringify(file), DAY).prioritiesDone).toEqual([
      { id: 'p_new', text: 'Send application' },
      { id: idOfText('p', 'Water the plants'), text: 'Water the plants' },
    ]);
  });

  it('a commitment is ticked and unticked by its id', () => {
    s().updateWeek('2026-W47', (w) => void w.priorities.push({ id: 'p1', text: 'Send application', done: false }));
    s().togglePriority('2026-W47', 'p1', DAY);
    expect(s().days[DAY].prioritiesDone).toEqual([{ id: 'p1', text: 'Send application' }]);
    s().updateWeek('2026-W47', (w) => void (w.priorities[0].text = 'Send the application'));
    expect(s().months['2026-11'].weeks['2026-W47'].priorities[0].done).toBe(true);
    s().togglePriority('2026-W47', 'p1', DAY);
    expect(s().days[DAY].prioritiesDone).toEqual([]);
  });

  it('an outlook item keeps its tick when moved or reworded, and a new one starts without', async () => {
    s().updateMonth('2026-11', (m) => void (m.setup = fourGoals('g1', 'Sleep')));
    const [report] = s().months['2026-11'].outlookItems;
    s().updateMonth('2026-11', (m) => void m.outlookDone.push(report.id));
    s().updateMonth('2026-11', (m) => void (m.setup!.outlook = 'Call the bank\nFinish the long report'));
    expect(s().months['2026-11'].outlookItems[1]).toEqual({ id: report.id, text: 'Finish the long report' });
    expect(s().months['2026-11'].outlookDone).toEqual([report.id]);
    const again = parseMonth(serializeMonth(s().months['2026-11']), 'x');
    expect(again.outlookItems).toEqual(s().months['2026-11'].outlookItems);
    expect(again.outlookDone).toEqual([report.id]);
    s().updateMonth('2026-11', (m) => void (m.setup!.outlook = 'Call the bank\nBook flights'));
    expect(s().months['2026-11'].outlookDone).toEqual([]);
  });

  it('reads the ticks of an outlook from before ids', () => {
    const old = JSON.parse(serializeMonth({ ...emptyMonth('2026-10'), setup: fourGoals('g1', 'Sleep') }));
    old.outlook_done = ['Call the bank'];
    const m = parseMonth(JSON.stringify(old), '2026-10');
    expect(m.outlookDone).toEqual([idOfText('o', 'Call the bank')]);
  });

  it('never gives a new item the id of one just removed', () => {
    const before = [{ id: 'o_x', text: 'Alpha one' }];
    expect(carryIds(before, ['Beta'], () => 'o_x')[0].id).toBe('o_x_2');
    expect(reworded('Finish the report', 'Finish the long report')).toBe(true);
    expect(reworded('Finish the report', 'Call the bank')).toBe(false);
  });
});

describe('the first start of this version', () => {
  it('copies every record as it is, once, before anything else', async () => {
    put(dayPath(DAY), '{"title":"As it was"}');
    put('2026/2026-11/media/a.jpg', 'photo');
    await s().init();
    s().updateDay(DAY, (d) => void (d.title = 'Changed'));
    await flushWrites();
    await s().init();
    const kept = [...mockDisk.keys()].filter((p) => p.startsWith(`${BACKUP}/`)).sort();
    expect(kept).toEqual([`${BACKUP}/${dayPath(DAY)}`, `${BACKUP}/done`].sort());
    expect(mockDisk.get(`${BACKUP}/${dayPath(DAY)}`)!.text).toBe('{"title":"As it was"}');
    expect(s().days[DAY].title).toBe('Changed');
  });
});

describe('time zone', () => {
  it('is kept for the day it was lived in, not for one filled in later', async () => {
    const today = s().today;
    s().updateDay(today, (d) => void (d.title = 'Here'));
    s().updateDay('2020-01-05', (d) => void (d.title = 'Long ago'));
    await flushWrites();
    expect(s().days[today].zone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(s().days['2020-01-05'].zone).toBe('');
    expect(serializeDay(s().days['2020-01-05'])).not.toContain('time_zone');
    const d = s().days[today];
    d.media = [
      { kind: 'photo', path: 'media/a.jpg', addedAt: '2026-11-20T10:00:00', zone: 'Asia/Tokyo', takenOffset: '+09:00' },
    ];
    expect(parseDay(serializeDay(d), today)).toEqual(d);
  });
});

describe('an idea and its name', () => {
  it('is renamed in one file, also for the months that used it', async () => {
    const e = s().addBankEntry('goals', 'health', 'Sleep early');
    s().updateMonth('2026-10', (m) => void (m.setup = fourGoals(e.id, 'Sleep early')));
    await flushWrites();
    const saved: string[] = [];
    const stop = onLocalWrite((p) => saved.push(p));
    s().updateBank((b) => void (b.goals.health[0].text = 'In bed by 11'));
    await flushWrites();
    stop();
    expect(saved).toEqual([BANK]);
    expect(s().months['2026-10'].setup!.goals.health.text).toBe('In bed by 11');
    await s().reload();
    await s().need('2026-10');
    expect(s().months['2026-10'].setup!.goals.health.text).toBe('In bed by 11');
  });

  it('keeps its name after it is deleted, and is reunited with its months when added again', async () => {
    const e = s().addBankEntry('goals', 'health', 'Sleep early');
    s().updateMonth('2026-10', (m) => void (m.setup = fourGoals(e.id, 'Sleep early')));
    s().removeBankEntry('goals', e.id);
    await flushWrites();
    await s().reload();
    expect(s().bank.goals.health).toEqual([]);
    expect(s().months['2026-10'].setup!.goals.health.text).toBe('Sleep early');
    expect(mockDisk.get(monthPath('2026-10'))!.text).toContain('Sleep early');
    expect(s().addBankEntry('goals', 'wise', 'sleep early').id).toBe(e.id);
    expect(s().bank.goals.wise.map((x) => x.id)).toEqual([e.id]);
    expect(s().bank.deleted).toEqual([]);
  });
});
