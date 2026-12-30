/** The way of a photo to Google Photos, against a pretend Pixel. */
import type { MediaRef } from '../src/domain/types';
import type { NativeMedia, Pairing, Sending } from '../src/photos/native';
import { googleLink, googleName, thumbFile } from '../src/photos/names';
import { readInvitation, Sender, type JournalSide } from '../src/photos/sender';
import type { Store } from '../src/storage/store';

const DAY = 24 * 3600_000;
const KEY = 'ab'.repeat(32);

class World {
  now = Date.parse('2026-12-30T12:00:00Z');
  files = new Map<string, string>();
  linked: { owner: string; ref: MediaRef }[] = [];
  online = true;
  /** id → what the Pixel has. */
  pixel = new Map<string, { state: string; name: string; content: string; album: string; backlog: boolean }>();
  staged = new Map<string, Sending & { item: { name: string; album: string; backlog: boolean }; content: string }>();
  asked: string[] = [];
  paired = true;
  store = {
    exists: (p: string) => this.files.has(p),
    uri: (p: string) => `file:///${p}`,
    readText: async (p: string) => this.files.get(p) ?? null,
    writeText: async (p: string, t: string) => void this.files.set(p, t),
    importFile: async (from: string, p: string) => void this.files.set(p, this.files.get(from.slice(8))!),
    remove: async (p: string) => void this.files.delete(p),
  } as unknown as Store;
  native: NativeMedia = {
    thumbnail: async (from, to) => {
      this.files.set(to.slice(8), `small ${this.files.get(from.slice(8))}`);
      return [1, 1];
    },
    recordingToVideo: async (from, to, title, detail) =>
      void this.files.set(to.slice(8), `film ${title}, ${detail}: ${this.files.get(from.slice(8))} ${Math.random()}`),
    ask: async (_, method, path) => {
      if (!this.online) return { code: 0, body: '' };
      this.asked.push(`${method} ${path}`);
      const id = /items\/([^/]+)$/.exec(path)?.[1];
      if (id) {
        const x = this.pixel.get(id);
        return x ? { code: 200, body: JSON.stringify({ state: x.state }) } : { code: 404, body: '' };
      }
      const state = /state=(\w+)/.exec(path)?.[1];
      const list = [...this.pixel].filter(([, x]) => x.state === state).map(([i]) => ({ id: i }));
      return { code: 200, body: JSON.stringify(state ? list : {}) };
    },
    start: async () => undefined,
    send: async (from, i) => {
      if (this.staged.has(i.id)) return;
      this.staged.set(i.id, {
        id: i.id,
        left: 1,
        state: '',
        problem: '',
        item: i,
        content: this.files.get(from.slice(8))!,
      });
    },
    sending: async () => [...this.staged.values()],
    forget: async (id) => void this.staged.delete(id),
    cancel: async (id) => {
      const s = this.staged.get(id);
      if (s && !s.left) return false;
      this.staged.delete(id);
      return true;
    },
    stop: async () => this.staged.clear(),
    free: () => 1e11,
  };
  journal: JournalSide = {
    places: async () => [...new Set(this.linked.map((l) => l.owner.slice(0, 7)))].sort().reverse(),
    mediaIn: async (p) => this.linked.filter((l) => l.owner.startsWith(p)),
    confirm: async (owner, path, name) => {
      const l = this.linked.find((x) => x.owner === owner && x.ref.path === path);
      if (l) l.ref = { ...l.ref, photos: name };
      return !!l;
    },
    title: (owner) => [owner, 'Recording'],
  };
  sender = () =>
    new Sender(
      this.store,
      this.native,
      this.journal,
      async () => (this.paired ? ({} as Pairing) : null),
      () => this.now,
    );
  link(owner: string, path: string, kind: MediaRef['kind'] = 'photo', extra: Partial<MediaRef> = {}) {
    const ref: MediaRef = { kind, path: `media/${path}`, addedAt: `${owner.slice(0, 10)}T10:00:00`, ...extra };
    this.linked.push({ owner, ref });
    this.files.set(`${owner.slice(0, 4)}/${owner.slice(0, 7)}/media/${path}`, `content of ${path}`);
    return ref;
  }
  /** iOS sends what is staged. */
  deliver() {
    for (const s of this.staged.values()) {
      if (!s.left) continue;
      const known = this.pixel.get(s.id);
      if (known && known.content !== s.content) {
        s.problem = '409 different content under a known id';
        continue;
      }
      if (!known)
        this.pixel.set(s.id, {
          state: 'received',
          name: s.item.name,
          album: s.item.album,
          backlog: s.item.backlog,
          content: s.content,
        });
      s.left = 0;
      s.state = 'received';
    }
  }
  /** Google Photos has backed up everything and freed it. */
  free() {
    for (const x of this.pixel.values()) if (x.state === 'received') x.state = 'cleared';
  }
  names = () => [...this.pixel.values()].map((x) => x.name).sort();
}
const LARGE = '2026/2026-12/media/LifeTracker_2026-12-30_10-00-00.heic';
const settle = async (s: Sender) => {
  await s.run();
  await s.run();
};

it('names files for Google Photos', () => {
  expect(googleName({ kind: 'photo', path: 'media/LifeTracker_2026-12-30_10-00-00.heic' })).toBe(
    'LifeTracker_2026-12-30_10-00-00.heic',
  );
  expect(googleName({ kind: 'photo', path: 'media/2026-11-19-1.jpg' })).toBe('LifeTracker_2026-11-19-1.jpg');
  expect(googleName({ kind: 'audio', path: 'media/LifeTracker_2026-12-30_10-00-00-2.m4a' })).toBe(
    'LifeTracker_2026-12-30_10-00-00-2.mp4',
  );
  expect(googleLink('LifeTracker_a b.jpg')).toBe('https://photos.google.com/search/LifeTracker_a%20b.jpg');
});

it('sends a new photo once, keeps it until Google Photos has it, and then keeps only the small one', async () => {
  const w = new World();
  let s = w.sender();
  await s.run();
  const ref = w.link('2026-12-30', 'LifeTracker_2026-12-30_10-00-00.heic');
  await s.added('2026-12-30', ref);
  await settle(s);
  w.deliver();
  await settle(s);
  expect([...w.pixel.values()]).toEqual([
    {
      state: 'received',
      name: 'LifeTracker_2026-12-30_10-00-00.heic',
      album: 'Life Tracker',
      backlog: false,
      content: 'content of LifeTracker_2026-12-30_10-00-00.heic',
    },
  ]);
  expect(w.staged.size).toBe(0);
  // Received by the Pixel is not in Google Photos yet.
  w.now += DAY;
  await settle(s);
  expect(w.files.has(LARGE)).toBe(true);
  expect(w.linked[0].ref.photos).toBeUndefined();
  w.free();
  await settle(s);
  expect(w.files.has(LARGE)).toBe(true); // asked only once a day
  w.now += DAY;
  s = w.sender();
  await settle(s);
  expect(w.linked[0].ref.photos).toBe('LifeTracker_2026-12-30_10-00-00.heic');
  expect(w.files.has(LARGE)).toBe(false);
  expect(w.files.get(thumbFile('2026-12-30', ref))).toMatch(/^small/);
  expect(await s.waiting()).toEqual([]);
  // And never again, even when the list of what waits is lost.
  w.files.delete('.photos.json');
  s = w.sender();
  await settle(s);
  w.deliver();
  expect(w.pixel.size).toBe(1);
});

it('sends everything from before, a little at a time, the new first', async () => {
  const w = new World();
  for (let i = 10; i < 40; i++) w.link('2026-10-05', `2026-10-05_10-00-${i}.jpg`);
  w.link('2026-09-05', '2026-09-05_10-00-00.m4a', 'audio');
  const pdf = w.link('2026-09-05', '2026-09-05_10-00-00 Ticket.pdf', 'document');
  w.link('2026-09-06', '2026-09-06_10-00-00.jpg', 'photo', { photos: 'LifeTracker_2026-09-06_10-00-00.jpg' });
  let s = w.sender();
  await s.run();
  expect(w.staged.size).toBe(2);
  await s.added('2026-12-30', w.link('2026-12-30', 'LifeTracker_2026-12-30_10-00-00.heic'));
  await settle(s);
  expect(w.staged.size).toBe(3);
  for (let i = 0; i < 60; i++) {
    w.deliver();
    if (i % 2) w.free();
    w.now += DAY;
    if (i === 7) s = w.sender();
    await settle(s);
  }
  expect(w.names()).toHaveLength(32);
  expect(new Set(w.names()).size).toBe(32);
  expect(w.names()[0]).toBe('LifeTracker_2026-09-05_10-00-00.mp4');
  expect(await s.waiting()).toEqual([]);
  expect(await s.lookedBack()).toBe(true);
  expect(w.files.has(`2026/2026-09/${pdf.path}`)).toBe(true);
  expect([...w.files.keys()].filter((f) => f.includes('/media/'))).toHaveLength(2);
  expect([...w.files.keys()].filter((f) => f.startsWith('.out'))).toEqual([]);
});

it('an app closed at any moment sends nothing twice, not even a recording that is made anew', async () => {
  const w = new World();
  let s = w.sender();
  await s.run();
  await s.added('2026-12-30', w.link('2026-12-30', 'LifeTracker_2026-12-30_10-00-00.m4a', 'audio'));
  await settle(s);
  // The parts were lost on the phone after the Pixel had them.
  w.deliver();
  w.staged.clear();
  s = w.sender();
  await settle(s);
  w.deliver();
  expect(w.pixel.size).toBe(1);
  expect((await s.waiting())[0].step).toBe('there');
});

it('taking something out stops it only while nothing has left', async () => {
  const w = new World();
  const s = w.sender();
  await s.run();
  const a = w.link('2026-12-30', 'LifeTracker_2026-12-30_10-00-00.heic');
  const b = w.link('2026-12-30', 'LifeTracker_2026-12-30_11-00-00.heic');
  await s.added('2026-12-30', a);
  await settle(s);
  w.linked = w.linked.filter((l) => l.ref !== a);
  await s.removed('2026-12-30', a.path);
  w.deliver();
  expect(w.pixel.size).toBe(0);
  await s.added('2026-12-30', b);
  await settle(s);
  w.deliver();
  await s.removed('2026-12-30', b.path);
  expect(await s.waiting()).toEqual([]);
  await settle(s);
  expect(w.names()).toEqual(['LifeTracker_2026-12-30_11-00-00.heic']);
});

it('a file that vanished from the Pixel without Google Photos goes again', async () => {
  const w = new World();
  const s = w.sender();
  await s.run();
  await s.added('2026-12-30', w.link('2026-12-30', 'LifeTracker_2026-12-30_10-00-00.heic'));
  await settle(s);
  w.deliver();
  await settle(s);
  for (const x of w.pixel.values()) x.state = 'missing';
  w.now += DAY;
  await settle(s);
  w.deliver();
  await settle(s);
  expect(w.files.has(LARGE)).toBe(true);
  w.free();
  w.now += DAY;
  await settle(s);
  expect(w.files.has(LARGE)).toBe(false);
});

it('without the Pixel nothing is lost, and after a week it says so', async () => {
  const w = new World();
  w.online = false;
  const s = w.sender();
  await s.run();
  await s.added('2026-12-30', w.link('2026-12-30', 'LifeTracker_2026-12-30_10-00-00.heic'));
  await settle(s);
  expect(await s.late()).toBe(0);
  w.now += 8 * DAY;
  await settle(s);
  expect(await s.late()).toBe(1);
  expect(w.files.has(LARGE)).toBe(true);
});

it('asks once a day, and only about what waits', async () => {
  const w = new World();
  const s = w.sender();
  await s.run();
  w.now += DAY;
  w.asked = [];
  await settle(s);
  expect(w.asked).toEqual(['POST /v1/health']);
  await settle(s);
  expect(w.asked).toHaveLength(1);
});

it('reads an invitation however it was copied', () => {
  const q = `u=https%3A%2F%2Frelay.example&r=secret&k=${KEY}`;
  const p = { relay: 'https://relay.example', relayKey: 'secret', secret: KEY };
  expect(readInvitation(`https://site.example/join#${q}`)).toEqual(p);
  expect(readInvitation(`Join: photobridge://join?${q}\n`)).toEqual(p);
  expect(readInvitation('https://site.example/join')).toBeNull();
  expect(readInvitation(`photobridge://pair?${q}`)).toBeNull();
});
