/**
 * The save path of the journal store: a failed save is reported and can be retried, a reload never
 * brings back an older copy of an edit still being saved, and new ideas land where they were asked to.
 */
const mockDisk = new Map<string, { text: string; modified: number }>();
let mockFail = 0;
let mockSlow = false;
let mockClock = 1;

jest.mock('../src/storage/file-store', () => ({
  FileStore: class {
    async list(folder = '') {
      return [...mockDisk]
        .filter(([p]) => (folder ? p.startsWith(`${folder}/`) : !p.startsWith('.')))
        .map(([path, f]) => ({ path, modified: f.modified, size: f.text.length }));
    }
    async remove(path: string) {
      mockDisk.delete(path);
    }
    async readText(path: string) {
      return mockDisk.get(path)?.text ?? null;
    }
    async writeText(path: string, text: string) {
      if (mockSlow) await new Promise((r) => setTimeout(r, 20));
      if (mockFail > 0) {
        mockFail--;
        throw new Error('No space left on device');
      }
      mockDisk.set(path, { text, modified: mockClock++ });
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

import { stillOffered } from '../src/domain/bank';
import { isSamePlace, landingTop, slotAt, type Block, type Lifted } from '../src/features/plan/idea-slots';
import { dayPath } from '../src/format/paths';
import { flushWrites, retryFailedSaves, useJournal } from '../src/state/journal';

const DAY = '2026-11-20';

beforeEach(async () => {
  mockDisk.clear();
  mockFail = 0;
  mockSlow = false;
  await useJournal.getState().reload();
  useJournal.setState({ saveError: null });
});

describe('journal saves', () => {
  it('reports a failed save, keeps the entry, and Retry writes it', async () => {
    mockFail = 1;
    useJournal.getState().updateDay(DAY, (d) => void (d.writing = 'A good day'));
    await flushWrites();
    expect(useJournal.getState().saveError).toMatch(/Could not save .*No space left/);
    expect(useJournal.getState().days[DAY].writing).toBe('A good day');
    expect(mockDisk.has(dayPath(DAY))).toBe(false);

    await retryFailedSaves();
    expect(useJournal.getState().saveError).toBeNull();
    expect(mockDisk.get(dayPath(DAY))?.text).toContain('A good day');
  });

  it('a reload waits for a save on its way, so the edit is neither reverted nor lost', async () => {
    mockSlow = true;
    useJournal.getState().updateDay(DAY, (d) => void (d.writing = 'First'));
    await useJournal.getState().reload();
    await useJournal.getState().need(DAY);
    expect(useJournal.getState().days[DAY]?.writing).toBe('First');
    useJournal.getState().updateDay(DAY, (d) => void (d.writing += ', then more'));
    await flushWrites();
    expect(mockDisk.get(dayPath(DAY))?.text).toContain('First, then more');
  });
});

describe('new ideas', () => {
  it('go to the chosen category; the same words again return the idea already there', () => {
    const s = useJournal.getState();
    const a = s.addBankEntry('hobbies', 'creative', 'Sketch daily');
    expect(useJournal.getState().bank.hobbies.creative.map((e) => e.id)).toContain(a.id);
    expect(useJournal.getState().bank.hobbies.social.some((e) => e.id === a.id)).toBe(false);
    const again = useJournal.getState().addBankEntry('hobbies', 'creative', '  sketch DAILY ');
    expect(again.id).toBe(a.id);
    expect(useJournal.getState().bank.hobbies.creative.filter((e) => e.text === 'Sketch daily')).toHaveLength(1);
  });

  it('bring back a retired idea instead of making a second one', () => {
    const a = useJournal.getState().addBankEntry('goals', 'wise', 'Read 20 pages');
    useJournal.getState().updateBank((b) => void (b.goals.wise.find((e) => e.id === a.id)!.retired = true));
    const back = useJournal.getState().addBankEntry('goals', 'wise', 'Read 20 pages');
    expect(back.id).toBe(a.id);
    expect(useJournal.getState().bank.goals.wise.find((e) => e.id === a.id)?.retired).toBe(false);
  });
});

describe('moving and deleting ideas', () => {
  const ids = (c: 'health' | 'wealth') => useJournal.getState().bank.goals[c].map((e) => e.id);

  it('moves an idea to the chosen place of another section, unchanged, and saves it', async () => {
    const s = useJournal.getState();
    const a = s.addBankEntry('goals', 'health', 'Save 10 euros');
    const b = s.addBankEntry('goals', 'wealth', 'Read the markets');
    const before = ids('wealth').length;
    s.moveBankEntry('goals', a.id, 'wealth', b.id);
    expect(ids('health')).not.toContain(a.id);
    expect(ids('wealth')).toHaveLength(before + 1);
    expect(ids('wealth').indexOf(a.id)).toBe(ids('wealth').indexOf(b.id) - 1);
    expect(useJournal.getState().bank.goals.wealth.find((e) => e.id === a.id)).toEqual(a);
    await flushWrites();
    const saved = JSON.parse(mockDisk.get('bank.json')!.text);
    expect(saved.goals.wealth.map((e: { id: string }) => e.id)).toEqual(ids('wealth'));
    s.moveBankEntry('goals', a.id, 'wealth', null);
    expect(ids('wealth').at(-1)).toBe(a.id);
    // Dropped on itself, or an idea that is gone: nothing changes.
    const same = ids('wealth');
    s.moveBankEntry('goals', a.id, 'wealth', a.id);
    s.moveBankEntry('goals', 'gone', 'wealth', null);
    expect(ids('wealth')).toEqual(same);
  });

  it('deletes only that idea, and a carried-over choice of it is not offered again', () => {
    const s = useJournal.getState();
    const a = s.addBankEntry('goals', 'health', 'Cold shower');
    const others = ids('health').filter((id) => id !== a.id);
    const choice = { text: a.text, bankId: a.id };
    expect(stillOffered(useJournal.getState().bank, 'goals', 'health', choice)).toBe(true);
    s.removeBankEntry('goals', a.id);
    expect(ids('health')).toEqual(others);
    expect(stillOffered(useJournal.getState().bank, 'goals', 'health', choice)).toBe(false);
  });
});

describe('where a dragged idea lands', () => {
  const row = (id: string, top: number) => ({ id, top, bottom: top + 50 });
  const blocks: Block[] = [
    { category: 'health', top: 100, bottom: 200, rows: [row('a', 100), row('b', 150)] },
    { category: 'wealth', top: 250, bottom: 300, rows: [] },
    { category: 'wise', top: 350, bottom: 450, rows: [row('c', 350)] },
  ];
  const a: Lifted = { id: 'a', retired: false, from: 'health', top: 100, height: 50 };

  it('finds the section and the place in it, also between and beyond sections', () => {
    expect(slotAt(blocks, 0)).toEqual({ category: 'health', before: 'a' });
    expect(slotAt(blocks, 190)).toEqual({ category: 'health', before: null });
    expect(slotAt(blocks, 240)).toEqual({ category: 'wealth', before: null });
    expect(slotAt(blocks, 360)).toEqual({ category: 'wise', before: 'c' });
    expect(slotAt(blocks, 999)).toEqual({ category: 'wise', before: null });
    expect(slotAt([], 10)).toBeNull();
  });

  it('knows its own place, and where the row settles', () => {
    expect(isSamePlace(blocks, a, { category: 'health', before: 'a' })).toBe(true);
    expect(isSamePlace(blocks, a, { category: 'health', before: 'b' })).toBe(true);
    expect(isSamePlace(blocks, a, { category: 'health', before: null })).toBe(false);
    expect(isSamePlace(blocks, { ...a, retired: true }, { category: 'health', before: null })).toBe(true);
    expect(isSamePlace(blocks, a, { category: 'wealth', before: null })).toBe(false);
    expect(landingTop(blocks, a, { category: 'wealth', before: null })).toBe(200);
    expect(landingTop(blocks, { ...a, id: 'c', from: 'wise', top: 350 }, { category: 'health', before: 'b' })).toBe(
      150,
    );
  });
});
