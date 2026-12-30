/** The one-way copy against a pretend Drive: what arrives, what is never sent, and what comes back. */
import { createHash } from 'crypto';
import JSZip from 'jszip';

import { emptyDay } from '../src/domain/types';
import { parseDay, serializeDay } from '../src/format/day';
import { dayPath } from '../src/format/paths';
import type { Store } from '../src/storage/store';
import { GoneError, type Remote } from '../src/sync/api';
import { Copy } from '../src/sync/copy';
import { unitOf } from '../src/sync/units';

jest.mock('expo-file-system', () => ({ Paths: {}, File: class {}, Directory: class {} }));
jest.mock('expo/fetch', () => ({}));
jest.mock('../src/sync/auth', () => ({}));

const DAY = 24 * 3600 * 1000;
const md5 = (b: string) => createHash('md5').update(Buffer.from(b, 'base64')).digest('hex');
const b64 = (t: string) => Buffer.from(t).toString('base64');

class Phone {
  files = new Map<string, string>();
  shut = new Set<string>();
  async list(folder = '') {
    return [...this.files.keys()]
      .filter((p) => (folder ? p.startsWith(`${folder}/`) : !p.startsWith('.')))
      .map((path) => ({ path, modified: 1, size: 1 }));
  }
  async readText(p: string) {
    if (this.shut.has(p)) throw new Error('locked');
    const f = this.files.get(p);
    return f == null ? null : Buffer.from(f, 'base64').toString();
  }
  async writeText(p: string, t: string) {
    this.files.set(p, b64(t));
  }
  async readBase64(p: string) {
    return this.files.get(p) ?? null;
  }
  async writeBase64(p: string, d: string) {
    this.files.set(p, d);
  }
  async remove(p: string) {
    this.files.delete(p);
  }
  exists(p: string) {
    return this.files.has(p);
  }
  async md5(p: string) {
    const f = this.files.get(p);
    return f == null ? null : md5(f);
  }
}

interface Item {
  id: string;
  name: string;
  parent: string | null;
  props: Record<string, string>;
  data: string[];
  binned: boolean;
  made: number;
}
class Drive implements Remote {
  items = new Map<string, Item>();
  log: string[] = [];
  now = Date.parse('2026-12-30T12:00:00Z');
  /** The connection breaks at this request; `arrives`: the request itself still got through. */
  cut = Infinity;
  arrives = false;
  phone!: Phone;
  private n = 0;
  private step(what: string): () => void {
    this.log.push(what);
    if (--this.cut > 0 || this.cut === Infinity) return () => undefined;
    if (!this.arrives) throw new Error('The network connection was lost.');
    return () => {
      throw new Error('The network connection was lost.');
    };
  }
  private get(id: string): Item {
    const i = this.items.get(id);
    if (!i) throw new GoneError('404');
    return i;
  }
  gone(i: Item): boolean {
    return i.binned || (!!i.parent && this.gone(this.items.get(i.parent)!));
  }
  async ids(n: number) {
    const end = this.step('ids');
    const out = Array.from({ length: n }, () => `id${++this.n}`);
    end();
    return out;
  }
  async list(key: string, value: string) {
    this.step(`list ${key}=${value}`);
    return [...this.items.values()]
      .filter((i) => i.props[key] === value && !this.gone(i))
      .map((i) => ({
        id: i.id,
        md5: i.data.length ? md5(i.data[i.data.length - 1]) : '',
        made: new Date(i.made).toISOString(),
        props: i.props,
      }));
  }
  async create(id: string, name: string, parent: string | null, props: Record<string, string>) {
    const end = this.step(`create ${name}`);
    if (parent) this.get(parent);
    if (!this.items.has(id)) this.items.set(id, { id, name, parent, props, data: [], binned: false, made: this.now });
    end();
  }
  async upload(id: string, path: string) {
    const end = this.step(`upload ${path}`);
    const i = this.get(id);
    i.data.push(this.phone.files.get(path)!);
    end();
    return { md5: md5(i.data[i.data.length - 1]), binned: this.gone(i) };
  }
  async copy(id: string, to: string, name: string, parent: string, props: Record<string, string>) {
    const end = this.step(`copy ${name}`);
    const i = this.get(id);
    if (!this.items.has(to))
      this.items.set(to, {
        id: to,
        name,
        parent,
        props,
        data: [i.data[i.data.length - 1]],
        binned: false,
        made: this.now,
      });
    end();
  }
  async bin(id: string) {
    const end = this.step(`bin ${this.items.get(id)?.name}`);
    if (this.items.has(id)) this.items.get(id)!.binned = true;
    end();
  }
  private read(id: string) {
    const i = this.get(id);
    return i.data[i.data.length - 1];
  }
  async text(id: string) {
    this.step(`text ${this.get(id).name}`);
    return Buffer.from(this.read(id), 'base64').toString();
  }
  async download(id: string, path: string) {
    this.step(`download ${this.get(id).name}`);
    this.phone.files.set(path, this.read(id));
  }
  async *earlier(id: string) {
    for (const d of [...this.get(id).data].reverse().slice(1)) yield Buffer.from(d, 'base64').toString();
  }
  names(lt2 = 'file') {
    return [...this.items.values()]
      .filter((i) => i.props.lt2 === lt2 && !this.gone(i))
      .map((i) => i.name)
      .sort();
  }
  one(name: string) {
    return [...this.items.values()].find((i) => i.name === name && !this.gone(i))!;
  }
}

const day = (d: string, writing = `Words of ${d}`) => serializeDay({ ...emptyDay(d), title: `Day ${d}`, writing });
let drive: Drive;
let phone: Phone;
let today: string;
let through: string;
const start = (p = phone) => {
  drive.phone = p;
  return new Copy(p as unknown as Store, drive, {
    today: () => today,
    through: () => through,
    months: () => [
      ...new Set([...p.files.keys()].map((f) => /^\d{4}\/(\d{4}-\d{2})\//.exec(f)?.[1] ?? '').filter(Boolean)),
    ],
    now: () => drive.now,
  });
};
const edit = async (c: Copy, path: string, text: string) => {
  await c.touch(path);
  await phone.writeText(path, text);
};
/** Runs as long as the connection breaks, a new app start each time. */
async function insist(p = phone): Promise<number> {
  for (let n = 1; ; n++) {
    try {
      await start(p).run();
      return n;
    } catch {
      drive.cut = Infinity;
      if (n > 5) throw new Error('never done');
    }
  }
}

beforeEach(async () => {
  drive = new Drive();
  phone = new Phone();
  today = '2026-12-30';
  through = '2026-10';
  for (const m of ['2026-09', '2026-10', '2026-11', '2026-12'])
    for (const d of ['01', '02', '03']) await phone.writeText(dayPath(`${m}-${d}`), day(`${m}-${d}`));
  await phone.writeText(
    'bank.json',
    '{"format":"journal-v2","goals":{"health":[{"id":"g1","text":"Sleep","added":"2026-01-01"}]}}',
  );
  await phone.writeText('README.txt', 'Read me');
  await phone.writeText('2026/2026-10/media/2026-10-01_10-00-00.jpg', 'a large photo');
  await phone.writeText('2026/2026-10/thumbs/2026-10-01_10-00-00.jpg', 'a small photo');
  await phone.writeText('2026/2026-10/media/2026-10-02_10-00-00 Contract.pdf', 'a document');
  await phone.writeText('2025/media/sealed-2025.m4a', 'the sealed note');
  await phone.writeText('.drafts.json', '{}');
});

const ALL = [
  '2025/media/sealed-2025.m4a',
  '2026-09.zip',
  '2026-10.zip',
  '2026/2026-10/media/2026-10-02_10-00-00 Contract.pdf',
  '2026/2026-11/2026-11-01.json',
  '2026/2026-11/2026-11-02.json',
  '2026/2026-11/2026-11-03.json',
  '2026/2026-12/2026-12-01.json',
  '2026/2026-12/2026-12-02.json',
  '2026/2026-12/2026-12-03.json',
  'README.txt',
  'bank.json',
];

it('sends finished months as packages, the rest as files, and no large photo', async () => {
  const c = start();
  expect((await c.run()).complete).toBe(true);
  expect(drive.names()).toEqual(ALL);
  const zip = await JSZip.loadAsync(drive.one('2026-10.zip').data[0], { base64: true });
  expect(
    Object.values(zip.files)
      .filter((f) => !f.dir)
      .map((f) => f.name),
  ).toEqual([
    dayPath('2026-10-01'),
    dayPath('2026-10-02'),
    dayPath('2026-10-03'),
    '2026/2026-10/thumbs/2026-10-01_10-00-00.jpg',
  ]);
  // Again, also after a restart: nothing to do, nothing asked.
  drive.log = [];
  await start().run();
  expect(drive.log).toEqual([]);
});

it('a change today is one request, however long the journal is', async () => {
  const c = start();
  await c.run();
  drive.log = [];
  await edit(c, dayPath('2026-12-03'), day('2026-12-03', 'More'));
  await c.run();
  expect(drive.log).toEqual([`upload ${dayPath('2026-12-03')}`]);
});

it('an old day replaces its month only, and the version before is kept for a year', async () => {
  const c = start();
  await c.run();
  drive.log = [];
  await edit(c, dayPath('2026-09-02'), day('2026-09-02', 'Changed'));
  await c.run();
  await edit(c, dayPath('2026-09-02'), day('2026-09-02', 'Changed twice'));
  await c.run();
  expect(drive.log).toEqual([
    'create Earlier versions, kept for a year',
    'copy 2026-09, before 2026-12-30',
    'upload .out/2026-09.zip',
    'upload .out/2026-09.zip',
  ]);
  expect(drive.names('earlier')).toEqual(['2026-09, before 2026-12-30']);
  drive.now += 366 * DAY;
  await c.run();
  expect(drive.names('earlier')).toEqual([]);
  expect(drive.names()).toEqual(ALL);
});

it.each([false, true])(
  'wherever the connection breaks, everything arrives exactly once (arrived: %s)',
  async (arrives) => {
    await start().run();
    const requests = drive.log.length;
    for (let cut = 1; cut <= requests; cut++) {
      drive = new Drive();
      drive.cut = cut;
      drive.arrives = arrives;
      for (const p of ['.copy.json']) phone.files.delete(p);
      expect(await insist()).toBeLessThanOrEqual(2);
      expect(drive.names()).toEqual(ALL);
      expect(drive.names('folder').length).toBe(3);
    }
  },
);

it('a new month: the one before the last becomes a package', async () => {
  const c = start();
  await c.run();
  today = '2027-01-01';
  through = '2026-11';
  drive.log = [];
  await c.run();
  expect(drive.names().filter((n) => n.includes('2026-11'))).toEqual(['2026-11.zip']);
  expect(drive.log.filter((l) => l.startsWith('upload'))).toEqual(['upload .out/2026-11.zip']);
});

it('deleting everything in Drive changes nothing here, and it fills up again', async () => {
  const c = start();
  await c.run();
  const before = new Map(phone.files);
  drive.items.clear();
  await edit(c, 'bank.json', '{"format":"journal-v2"}');
  expect((await c.run()).complete).toBe(true);
  expect(drive.names()).toEqual(ALL);
  drive.one('Life Tracker copy').binned = true;
  drive.now += 8 * DAY;
  await c.run();
  expect(drive.names()).toEqual(ALL);
  for (const [p, v] of before) if (!p.startsWith('.') && p !== 'bank.json') expect(phone.files.get(p)).toBe(v);
});

it('once a week, one look finds what is missing or was changed in Drive', async () => {
  const c = start();
  await c.run();
  drive.one('2026-09.zip').binned = true;
  drive.one('bank.json').data.push(b64('nonsense'));
  drive.now += 8 * DAY;
  drive.log = [];
  await c.run();
  expect(drive.log.filter((l) => l.startsWith('list'))).toHaveLength(3);
  expect(drive.names()).toEqual(ALL);
  expect(drive.one('bank.json').data.at(-1)).toBe(phone.files.get('bank.json'));
});

it('an empty phone is filled first, sealed note and documents too, and sends nothing before', async () => {
  await start().run();
  for (let cut = 1; cut < 16; cut++) {
    const other = new Phone();
    drive.log = [];
    drive.cut = cut;
    await insist(other);
    const visible = (p: Phone) => [...p.files].filter(([k]) => !k.startsWith('.') && k !== 'README.txt').sort();
    expect(visible(other)).toEqual(visible(phone).filter(([k]) => !k.endsWith('.jpg') || k.includes('thumbs')));
    expect(drive.log.filter((l) => /^(upload|create|copy|bin)/.test(l))).toEqual([]);
  }
});

it('what was entered on the new phone before is added, not lost and not in the way', async () => {
  await start().run();
  const other = new Phone();
  await other.writeText(
    'bank.json',
    '{"format":"journal-v2","goals":{"health":[{"id":"g9","text":"Walk","added":"2026-12-30"}]}}',
  );
  await other.writeText(dayPath('2026-12-03'), day('2026-12-03', 'Written on the new phone'));
  phone = other;
  await start().run();
  expect(await other.readText('bank.json')).toMatch(/Sleep[\s\S]*Walk/);
  const d = parseDay((await other.readText(dayPath('2026-12-03')))!, '2026-12-03');
  expect(d.writing).toBe('Words of 2026-12-03\n\nWritten on the new phone');
  expect(drive.one(dayPath('2026-12-03')).data.at(-1)).toBe(other.files.get(dayPath('2026-12-03')));
});

it.each([dayPath('2026-12-02'), dayPath('2026-09-02')])(
  'a damaged %s is never sent, and put right from Drive',
  async (path) => {
    const c = start();
    await c.run();
    const good = phone.files.get(path);
    await edit(c, path, '{"cut');
    // The app has not noticed yet.
    expect((await c.run()).complete).toBe(false);
    expect(drive.one(path.includes('-12-') ? path : '2026-09.zip').data).toHaveLength(1);
    const r = await c.run([path]);
    expect([r.brought, r.complete]).toEqual([1, true]);
    expect(phone.files.get(path)).toBe(good);
  },
);

it('a damaged record is put right from an earlier version when the newest is damaged too', async () => {
  const c = start();
  await c.run();
  const path = dayPath('2026-12-02');
  const good = phone.files.get(path);
  drive.one(path).data.push(b64('{"cut'));
  await edit(c, path, '{"cut');
  await c.run([path]);
  expect(phone.files.get(path)).toBe(good);
});

it('files iOS keeps shut for now are neither sent nor replaced', async () => {
  const c = start();
  await c.run();
  const path = dayPath('2026-12-02');
  await edit(c, path, day('2026-12-02', 'New'));
  phone.shut.add(path);
  expect(await c.run([path])).toEqual({ sent: 0, brought: 0, complete: false });
  phone.shut.clear();
  expect((await c.run()).sent).toBe(1);
});

it('a change made while its file is being sent is sent after it', async () => {
  const c = start();
  await c.run();
  const path = dayPath('2026-12-02');
  await edit(c, path, day('2026-12-02', 'One'));
  const upload = drive.upload.bind(drive);
  drive.upload = async (id, p) => {
    const r = await upload(id, p);
    drive.upload = upload;
    await edit(c, path, day('2026-12-02', 'Two'));
    return r;
  };
  expect((await c.run()).complete).toBe(false);
  await c.run();
  expect(drive.one(path).data.at(-1)).toBe(phone.files.get(path));
});

it('the old folder goes only when nothing waits', async () => {
  drive.items.set('old', {
    id: 'old',
    name: 'Life-Tracker',
    parent: null,
    props: { lt: 'app' },
    data: [],
    binned: false,
    made: 0,
  });
  const c = start();
  await c.retireOld();
  expect(drive.items.get('old')!.binned).toBe(false);
  await c.run();
  await edit(c, 'bank.json', '{"format":"journal-v2"}');
  await c.retireOld();
  expect(drive.items.get('old')!.binned).toBe(false);
  await c.run();
  await c.retireOld();
  expect(drive.items.get('old')!.binned).toBe(true);
});

it('knows where everything belongs', () => {
  expect(unitOf('2026/2026-10/health.json', '2026-10')).toBe('2026-10');
  expect(unitOf('2026/2026-11/health.json', '2026-10')).toBe('2026/2026-11/health.json');
  expect(unitOf('2026/media/2026-01-01_10-00-00.mov', '2026-10')).toBeNull();
  expect(unitOf('2026/thumbs/2026-01-01_10-00-00.jpg', '2026-10')).toBe('2026/thumbs/2026-01-01_10-00-00.jpg');
  expect(unitOf('viewer.html', '2026-10')).toBeNull();
  expect(unitOf('Archive/markdown-before-1.39/bank.md', '2026-10')).toBe('Archive/markdown-before-1.39/bank.md');
});

it('the same month makes the same package whenever it is packed', async () => {
  await start().run();
  const real = Date.now;
  const later = real() + 3 * 3600 * 1000;
  const RealDate = Date;
  // JSZip stamps whatever has no date of its own with the time of packing.
  global.Date = class extends RealDate {
    constructor(...a: unknown[]) {
      super(...((a.length ? a : [later]) as [number]));
    }
    static now = () => later;
  } as DateConstructor;
  try {
    const other = new Phone();
    drive.log = [];
    await insist(other);
    expect(drive.log.filter((l) => l.startsWith('upload'))).toEqual([]);
  } finally {
    global.Date = RealDate;
  }
});
