import JSZip from 'jszip';

import type { ISODate, MonthId } from '../domain/types';
import { monthFolder, README } from '../format/paths';
import { withHeld } from '../storage/held';
import type { Store } from '../storage/store';
import { GoneError, type Remote, type RemoteFile } from './api';
import { isRecord, readable } from './repair';
import { isKept, isPackage, monthIn, unitOf, type Unit } from './units';

/**
 * The copy in Google Drive. The phone writes, Drive receives: nothing that happens in Drive changes anything here.
 * What changed is written down before it changes (`touch`), and only that is sent. The one time files come the
 * other way is on a phone that has never sent anything: it is filled from the copy first, and sends nothing before.
 */
const STATE = '.copy.json';
const OUT = '.out';
const WEEK = 7 * 24 * 3600 * 1000;
const YEAR = 365 * 24 * 3600 * 1000;
/** In the zip, so that the same files always make the same package (a folder entry would carry the time of packing). */
const SAME = { date: new Date('2000-01-01T00:00:00Z'), createFolders: false } as const;

interface Sent {
  id: string;
  /** What Drive has, or '' while the first upload is not done. */
  md5: string;
  /** The day the version before was last put aside, and the id of that copy while it is being made. */
  kept?: ISODate;
  keeping?: { id: string; day: ISODate };
}
interface State {
  v: 1;
  /** The folders, by name. */
  folders: Partial<Record<Folder, string>>;
  /** Ids given to folders that are just being made. */
  making?: Partial<Record<Folder, string>>;
  files: Record<Unit, Sent>;
  touched: Record<string, true>;
  /** 'new' until this phone knows whether there is a copy already; then being filled from it; then in use. */
  phase: 'new' | 'restoring' | 'on';
  /** Units already brought back, while restoring. */
  back?: Record<Unit, true>;
  checked: number;
  /** The last time everything had arrived, and since when it has not (ms). */
  done: number | null;
  failing: number | null;
  /** Damaged records no good copy exists of anywhere: the month is sent without them. */
  lost?: string[];
  oldGone?: true;
}
type Folder = 'root' | 'now' | 'months' | 'earlier';
const NAMES: Record<Folder, string> = {
  root: 'Life Tracker copy',
  now: 'This month and lists',
  months: 'Finished months',
  earlier: 'Earlier versions, kept for a year',
};

const fresh = (): State => ({
  v: 1,
  folders: {},
  files: {},
  touched: {},
  phase: 'new',
  checked: 0,
  done: null,
  failing: null,
});

export interface CopyContext {
  today(): ISODate;
  /** The last finished month, and every month up to it. */
  through(): MonthId;
  months(): MonthId[];
  now?(): number;
}
export interface CopyResult {
  sent: number;
  /** Files written here: a restore, or damaged ones put right. */
  brought: number;
  /** Nothing waits any more. */
  complete: boolean;
}

export class Copy {
  private state: State | null = null;
  /** How often a path was touched since the app started: what changes while it is sent is sent again. */
  private touches = new Map<string, number>();

  constructor(
    /** Writing through this one does not count as a change. */
    private store: Store,
    private remote: Remote,
    private ctx: CopyContext,
  ) {}

  private now = () => this.ctx.now?.() ?? Date.now();

  async open(): Promise<State> {
    if (!this.state) {
      try {
        const s = JSON.parse((await this.store.readText(STATE)) ?? 'null') as State | null;
        this.state ??= s?.v === 1 ? s : fresh();
      } catch {
        // Without it, what is in Drive is compared with what is here, as on a new phone.
        this.state ??= fresh();
      }
    }
    return this.state;
  }
  /** One save after another, the newest last. */
  private saving: Promise<void> = Promise.resolve();
  private save(): Promise<void> {
    const text = JSON.stringify(this.state);
    const next = this.saving.catch(() => undefined).then(() => this.store.writeText(STATE, text));
    this.saving = next;
    return next;
  }

  /** Before a file changes: it is written down once, until it has been sent. */
  async touch(path: string): Promise<void> {
    if (path.split('/').some((p) => p.startsWith('.'))) return;
    this.touches.set(path, (this.touches.get(path) ?? 0) + 1);
    const s = await this.open();
    if (s.phase === 'new' || s.touched[path]) return;
    s.touched[path] = true;
    await this.save();
  }

  async waiting(): Promise<boolean> {
    const s = await this.open();
    return s.phase !== 'on' || Object.keys(s.touched).some((p) => unitOf(p, this.ctx.through()));
  }

  /** Sends what waits. `damaged`: records the app could not read. */
  async run(damaged: string[] = [], progress?: (done: number, all: number) => void): Promise<CopyResult> {
    const s = await this.open();
    try {
      const out = { sent: 0, brought: 0, complete: false };
      if (s.phase !== 'on') out.brought += await this.begin(s, progress);
      if (damaged.length) out.brought += await this.repair(s, damaged);
      for (let round = 0; round < 3; round++) {
        if (this.now() - s.checked >= WEEK) await this.check(s);
        try {
          out.sent += await this.sendAll(s);
          break;
        } catch (e) {
          // Someone emptied the folder in Drive: look at all of it, and fill it again.
          if (!(e instanceof GoneError) || round === 2) throw e;
          s.checked = 0;
        }
      }
      out.complete = !(await this.waiting());
      if (out.complete) {
        s.done = this.now();
        s.failing = null;
      } else s.failing ??= this.now();
      await this.save();
      return out;
    } catch (e) {
      s.failing ??= this.now();
      await this.save();
      throw e;
    }
  }

  // ---------- Sending ----------

  private async sendAll(s: State): Promise<number> {
    const through = this.ctx.through();
    // A month that is finished since the last time goes from single files to one package.
    const months = new Set<MonthId>();
    for (const u of Object.keys(s.files)) {
      const m = monthIn(u);
      if (m && unitOf(u, through) === m) months.add(m);
    }
    const units = new Map<Unit, string[]>();
    for (const m of months) units.set(m, []);
    for (const p of Object.keys(s.touched)) {
      const u = unitOf(p, through);
      if (u) units.set(u, [...(units.get(u) ?? []), p]);
      else delete s.touched[p];
    }
    let sent = 0;
    for (const [unit, paths] of units) {
      const before = paths.map((p) => this.touches.get(p));
      const r = isPackage(unit) ? await this.sendMonth(s, unit) : await this.send(s, unit, unit);
      if (r === 'later') continue;
      if (r === 'sent') sent++;
      paths.forEach((p, i) => {
        if (this.touches.get(p) === before[i]) delete s.touched[p];
      });
      if (isPackage(unit))
        for (const [u, f] of Object.entries(s.files))
          if (monthIn(u) === unit && unitOf(u, through) === unit) {
            await this.remote.bin(f.id);
            delete s.files[u];
          }
      await this.save();
    }
    return sent;
  }

  private async sendMonth(s: State, month: MonthId): Promise<'sent' | 'same' | 'later'> {
    const zip = new JSZip();
    const files = (await this.store.list(monthFolder(month))).map((f) => f.path).filter((p) => unitOf(p, month));
    let n = 0;
    for (const path of files.sort()) {
      if (unitOf(path, month) !== month) continue;
      if (isRecord(path)) {
        const text = await this.readGood(path);
        if (text === null) {
          if (s.lost?.includes(path)) continue;
          return 'later';
        }
        zip.file(path, text, SAME);
      } else zip.file(path, (await this.store.readBase64(path)) ?? '', { base64: true, ...SAME });
      n++;
    }
    const out = `${OUT}/${month}.zip`;
    if (n)
      await this.store.writeBase64(
        out,
        await zip.generateAsync({ type: 'base64', compression: 'DEFLATE', compressionOptions: { level: 6 } }),
      );
    try {
      return await this.send(s, month, out);
    } finally {
      await this.store.remove(out);
    }
  }

  /** The text of a record that can be read, or null: damaged, or shut by iOS while the iPhone is locked. */
  private async readGood(path: string): Promise<string | null> {
    try {
      const text = await this.store.readText(path);
      return text != null && readable(path, text) ? text : null;
    } catch {
      return null;
    }
  }

  private async send(s: State, unit: Unit, path: string): Promise<'sent' | 'same' | 'later'> {
    let f = s.files[unit];
    if (!this.store.exists(path)) {
      if (f && !isPackage(unit)) {
        await this.remote.bin(f.id);
        delete s.files[unit];
        return 'sent';
      }
      return 'same';
    }
    if (isRecord(path) && (await this.readGood(path)) === null) return s.lost?.includes(path) ? 'same' : 'later';
    const md5 = await this.store.md5(path);
    if (md5 === null) return 'later';
    if (f?.md5 === md5) return 'same';
    if (!f) {
      f = s.files[unit] = { id: await this.id(), md5: '' };
      await this.save();
    }
    if (!f.md5) {
      const folder = await this.folder(s, isPackage(unit) ? 'months' : 'now');
      await this.remote.create(f.id, isPackage(unit) ? `${unit}.zip` : unit, folder, { lt2: 'file', unit });
    } else if (isKept(unit) && f.kept !== this.ctx.today()) {
      // The version it replaces, once a day at most.
      const day = this.ctx.today();
      if (f.keeping?.day !== day) {
        f.keeping = { id: await this.id(), day };
        await this.save();
      }
      await this.remote.copy(f.id, f.keeping.id, `${unit}, before ${day}`, await this.folder(s, 'earlier'), {
        lt2: 'earlier',
        unit,
        day,
      });
      f.kept = day;
      delete f.keeping;
      await this.save();
    }
    const r = await this.remote.upload(f.id, path);
    if (r.binned) throw new GoneError('In the bin');
    f.md5 = r.md5;
    return 'sent';
  }

  private spare: string[] = [];
  private async id(): Promise<string> {
    if (!this.spare.length) this.spare = await this.remote.ids(50);
    return this.spare.pop()!;
  }

  private async folder(s: State, name: Folder): Promise<string> {
    const known = s.folders[name];
    if (known) return known;
    const parent = name === 'root' ? null : await this.folder(s, 'root');
    s.making ??= {};
    const id = (s.making[name] ??= await this.id());
    await this.save();
    await this.remote.create(id, NAMES[name], parent, { lt2: 'folder', name });
    s.folders[name] = id;
    delete s.making[name];
    await this.save();
    return id;
  }

  // ---------- Once a week ----------

  /** Compares the list of what is in Drive with what was sent. What is missing or different is sent again. */
  private async check(s: State): Promise<void> {
    const there = await this.remote.list('lt2', 'file');
    const folders = await this.remote.list('lt2', 'folder');
    const has = new Map(there.map((f) => [f.id, f]));
    for (const [name, id] of Object.entries(s.folders) as [Folder, string][])
      if (!folders.some((f) => f.id === id)) delete s.folders[name];
    for (const [unit, f] of Object.entries(s.files)) {
      const r = has.get(f.id);
      if (r?.md5 === f.md5) continue;
      if (r) f.md5 = r.md5 || '?';
      else delete s.files[unit];
      s.touched[isPackage(unit) ? `${monthFolder(unit)}/month.json` : unit] = true;
    }
    for (const m of this.ctx.months())
      if (m <= this.ctx.through() && !s.files[m]) s.touched[`${monthFolder(m)}/month.json`] = true;
    for (const f of await this.remote.list('lt2', 'earlier'))
      if (this.now() - Date.parse(f.made) > YEAR) await this.remote.bin(f.id);
    s.checked = this.now();
    await this.save();
  }

  private async touchAll(s: State): Promise<void> {
    for (const f of await this.store.list()) if (unitOf(f.path, this.ctx.through())) s.touched[f.path] = true;
  }

  // ---------- A phone that has never sent anything ----------

  private async begin(s: State, progress?: (done: number, all: number) => void): Promise<number> {
    let there = await this.remote.list('lt2', 'file');
    let old = false;
    if (!there.length && s.phase === 'new' && !(await this.store.list()).some((f) => monthIn(f.path))) {
      // An empty app and only the copy an earlier version made: that one then, with its photos.
      there = (await this.remote.list('lt', 'file')).map((f) => ({ ...f, props: { unit: f.props.path ?? '' } }));
      old = true;
    }
    there = there.filter((f) => f.md5 && f.props.unit && !f.props.unit.endsWith('.tmp'));
    let brought = 0;
    if (there.length) {
      s.phase = 'restoring';
      s.back ??= {};
      await this.save();
      // Lists and settings first, then the newest months: useful at once, should it be interrupted.
      const rank = (f: RemoteFile) => (monthIn(f.props.unit) || isPackage(f.props.unit) ? 1 : 0);
      const key = (f: RemoteFile) => monthIn(f.props.unit) ?? f.props.unit;
      there.sort((a, b) => rank(a) - rank(b) || (key(a) < key(b) ? 1 : -1));
      let n = 0;
      for (const f of there) {
        const unit = f.props.unit;
        if (!s.back[unit]) {
          brought += await this.bringBack(unit, f.id);
          s.back[unit] = true;
          if (!old) s.files[unit] = { id: f.id, md5: f.md5 };
          await this.save();
        }
        progress?.(++n, there.length);
      }
      if (!old) for (const f of await this.remote.list('lt2', 'folder')) s.folders[f.props.name as Folder] ??= f.id;
      delete s.back;
    }
    s.phase = 'on';
    // Whatever is the same there already is only compared.
    await this.touchAll(s);
    s.checked = this.now();
    await this.save();
    return brought;
  }

  private async bringBack(unit: Unit, id: string): Promise<number> {
    if (!isPackage(unit)) {
      if (isRecord(unit)) return this.put(unit, await this.remote.text(id));
      if (this.store.exists(unit) || unit === README) return 0;
      await this.remote.download(id, unit);
      return 1;
    }
    let n = 0;
    for (const e of await this.unpack(unit, id)) {
      if (isRecord(e.name)) n += await this.put(e.name, await e.async('string'));
      else if (!this.store.exists(e.name)) {
        await this.store.writeBase64(e.name, await e.async('base64'));
        n++;
      }
    }
    return n;
  }

  /** The files of a package that belong in it. */
  private async unpack(month: MonthId, id: string): Promise<JSZip.JSZipObject[]> {
    const path = `${OUT}/${month}.zip`;
    try {
      await this.remote.download(id, path);
      const zip = await JSZip.loadAsync((await this.store.readBase64(path)) ?? '', { base64: true });
      return Object.values(zip.files).filter(
        (e) => !e.dir && monthIn(e.name) === month && !e.name.split('/').some((p) => p === '..' || p.startsWith('.')),
      );
    } finally {
      await this.store.remove(path);
    }
  }

  /** A record from the copy. What was entered here before it came is added to it. */
  private async put(path: string, text: string): Promise<number> {
    if (!readable(path, text)) return 0;
    const here = await this.store.readText(path);
    const next = here != null && readable(path, here) && here !== text ? withHeld(path, text, here) : text;
    if (next === here) return 0;
    await this.store.writeText(path, next);
    return 1;
  }

  // ---------- Damaged records ----------

  private async repair(s: State, damaged: string[]): Promise<number> {
    let n = 0;
    let earlier: RemoteFile[] | null = null;
    for (const path of damaged) {
      // Shut by iOS for the moment is not damaged.
      let text: string | null;
      try {
        text = await this.store.readText(path);
      } catch {
        continue;
      }
      if (!isRecord(path) || (text != null && readable(path, text))) continue;
      const unit = unitOf(path, this.ctx.through())!;
      const units = [unit, ...(isPackage(unit) ? [path] : monthIn(path) ? [monthIn(path)!] : [])];
      earlier ??= (await this.remote.list('lt2', 'earlier')).sort((a, b) => (a.made < b.made ? 1 : -1));
      const copies = [
        ...units.flatMap((u) => (s.files[u]?.md5 ? [{ unit: u, id: s.files[u].id }] : [])),
        ...earlier.filter((f) => units.includes(f.props.unit)).map((f) => ({ unit: f.props.unit, id: f.id })),
      ];
      const good = await this.goodCopy(path, copies);
      s.lost = s.lost?.filter((p) => p !== path);
      if (good != null) {
        await this.touch(path);
        await this.store.writeText(path, good);
        n++;
      } else s.lost = [...(s.lost ?? []), path];
    }
    return n;
  }

  private async goodCopy(path: string, copies: { unit: Unit; id: string }[]): Promise<string | null> {
    for (const c of copies) {
      if (isPackage(c.unit)) {
        const e = (await this.unpack(c.unit, c.id)).find((x) => x.name === path);
        const text = await e?.async('string');
        if (text != null && readable(path, text)) return text;
        continue;
      }
      const text = await this.remote.text(c.id);
      if (readable(path, text)) return text;
      for await (const v of this.remote.earlier(c.id)) if (readable(path, v)) return v;
    }
    return null;
  }

  // ---------- The folder of the sync before 1.47 ----------

  /** Goes to Drive's bin once this copy is complete. The caller knows that every photo is in Google Photos. */
  async retireOld(): Promise<void> {
    const s = await this.open();
    if (s.oldGone || s.phase !== 'on' || (await this.waiting())) return;
    for (const f of await this.remote.list('lt', 'app')) await this.remote.bin(f.id);
    s.oldGone = true;
    await this.save();
  }
}
