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
    async list() {
      return [...mockDisk].map(([path, f]) => ({ path, modified: f.modified, size: f.text.length }));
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
