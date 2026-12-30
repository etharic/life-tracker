/** The sync against a pretend Drive: a damaged record is never sent, and is replaced by a good copy. */
import { createHash } from 'crypto';

import { serializeDay } from '../src/format/day';
import { emptyDay } from '../src/domain/types';
import { dayPath } from '../src/format/paths';
import { runSync } from '../src/sync/drive';
import type { FileStore } from '../src/storage/file-store';

const mockFiles = new Map<string, string>();
jest.mock('expo-file-system', () => {
  class Directory {
    path: string;
    constructor(...p: unknown[]) {
      this.path = p.map((x) => (typeof x === 'string' ? x : (x as { path: string }).path)).join('/');
    }
    exists = true;
    create() {}
  }
  class File extends Directory {
    get parentDirectory() {
      return new Directory(this.path.slice(0, this.path.lastIndexOf('/')));
    }
    // @ts-expect-error a getter in place of the folder's field
    get exists() {
      return mockFiles.has(this.path);
    }
    set exists(_: boolean) {}
    async text() {
      return mockFiles.get(this.path)!;
    }
    async write(t: string) {
      mockFiles.set(this.path, t);
    }
    delete() {
      mockFiles.delete(this.path);
    }
    async move(to: { path: string }) {
      mockFiles.set(to.path, mockFiles.get(this.path)!);
      mockFiles.delete(this.path);
    }
  }
  return { Directory, File, Paths: { document: 'doc', cache: 'cache' } };
});
jest.mock('../src/sync/auth', () => ({ accessToken: async () => 'token' }));

const DAY = '2026-11-20';
const mockPath = dayPath(DAY);
const mockMd5 = (s: string) => createHash('md5').update(s).digest('hex');
const text = (writing: string) => serializeDay({ ...emptyDay(DAY), writing });

/** The one file in Drive, its versions oldest first. */
let mockVersions: string[] = [];
let mockSent: string[] = [];
jest.mock('expo/fetch', () => ({
  fetch: async (url: string, init: { method?: string; body?: { path: string } }) => {
    const answer = (body: unknown) => ({
      ok: true,
      status: 200,
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    });
    const u = decodeURIComponent(url);
    if (u.includes('/upload/')) {
      const t = mockDisk.get(mockPath)!;
      mockSent.push(t);
      mockVersions.push(t);
      return answer({ md5Checksum: mockMd5(t) });
    }
    const rev = /revisions\/v(\d+)\?alt=media/.exec(u);
    if (rev) return answer(mockVersions[Number(rev[1])]);
    if (u.includes('/revisions?'))
      return answer({ revisions: mockVersions.map((_, i) => ({ id: `v${i}`, modifiedTime: `2026-11-2${i}` })) });
    if (u.includes('?alt=media')) return answer(mockVersions[mockVersions.length - 1]);
    if (init.method === 'POST') return answer({ id: 'new' });
    return answer({
      files: [
        { id: 'app', appProperties: { lt: 'app' } },
        { id: 'root', parents: ['app'], appProperties: { lt: 'root' } },
        { id: 'backups', parents: ['app'], appProperties: { lt: 'backups' } },
        {
          id: 'day',
          md5Checksum: mockMd5(mockVersions[mockVersions.length - 1]),
          appProperties: { lt: 'file', path: mockPath },
        },
      ],
    });
  },
}));

const mockDisk = new Map<string, string>();
let clock = 1;
const times = new Map<string, number>();
let locked = false;
const put = (t: string) => {
  mockDisk.set(mockPath, t);
  times.set(mockPath, clock++);
};
const store = {
  list: async () => [...mockDisk].map(([path, t]) => ({ path, modified: times.get(path)!, size: t.length })),
  readText: async (p: string) => {
    if (locked) throw new Error('not permitted');
    return mockDisk.get(p) ?? null;
  },
  writeText: async (_: string, t: string) => put(t),
  md5: async (p: string) => mockMd5(mockDisk.get(p)!),
  fileRef: (p: string) => ({
    path: p,
    exists: mockDisk.has(p),
    modificationTime: times.get(p),
    size: mockDisk.get(p)?.length,
  }),
} as unknown as FileStore;

beforeEach(async () => {
  mockFiles.clear();
  mockDisk.clear();
  mockSent = [];
  locked = false;
  mockVersions = [text('First'), text('Second')];
  put(text('Second'));
  await runSync(store);
});

it('an ordinary edit is sent', async () => {
  put(text('Third'));
  await runSync(store);
  expect(mockSent).toEqual([text('Third')]);
});

it.each(['', '{"cut', '\u0000'])('a damaged file is not sent; the good copy comes back (%j)', async (broken) => {
  put(broken);
  expect((await runSync(store)).repaired).toBe(1);
  expect(mockSent).toEqual([]);
  expect(mockDisk.get(mockPath)).toBe(text('Second'));
  expect(await runSync(store)).toMatchObject({ repaired: 0, uploaded: 0, downloaded: 0, conflicts: [] });
});

it('when Drive has the damaged one too, its earlier version comes back and is sent', async () => {
  put('{"cut');
  mockVersions.push('{"cut');
  expect((await runSync(store)).repaired).toBe(1);
  expect(mockDisk.get(mockPath)).toBe(text('Second'));
  await runSync(store);
  expect(mockSent).toEqual([text('Second')]);
});

it('one damaged everywhere before is repaired once the app reports it', async () => {
  put('{"cut');
  mockVersions = ['{"cut'];
  expect((await runSync(store)).repaired).toBe(0);
  expect(mockDisk.get(mockPath)).toBe('{"cut');
  mockVersions = [text('First'), '{"cut'];
  expect((await runSync(store, [mockPath])).repaired).toBe(1);
  expect(mockDisk.get(mockPath)).toBe(text('First'));
});

it('a file iOS keeps shut is neither sent nor replaced', async () => {
  put(text('Third'));
  locked = true;
  expect(await runSync(store)).toMatchObject({ repaired: 0, uploaded: 0, downloaded: 0 });
  locked = false;
  expect(mockDisk.get(mockPath)).toBe(text('Third'));
  await runSync(store);
  expect(mockSent).toEqual([text('Third')]);
});

it('a record damaged in Drive never replaces the good one here', async () => {
  mockVersions.push('{"cut');
  await runSync(store);
  expect(mockDisk.get(mockPath)).toBe(text('Second'));
});
