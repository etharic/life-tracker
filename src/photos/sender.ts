import type { MediaRef } from '../domain/types';
import { mediaFile } from '../format/paths';
import type { Store } from '../storage/store';
import type { NativeMedia, Pairing } from './native';
import { googleName, hasThumb, isLarge, stemOf, thumbFile } from './names';

/**
 * Brings every photo, video and recording of the journal to Google Photos, through the Pixel of Photo Bridge, and lets
 * go of the large copy here once Google Photos has it. Only the Pixel's word "cleared" counts for that: Google Photos
 * itself freed the file there, which it does only with what it has backed up.
 *
 * What waits is in one small file. Everything sent has an id made from its place in the journal, so sending it twice is
 * noticed by the Pixel and changes nothing.
 */
const STATE = '.photos.json';
const ALBUM = 'Life Tracker';
export const THUMB_EDGE = 640;
const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** Files on their way at the same time: today's, and those from before. */
const MOVING = 4;
const MOVING_OLD = 2;
/** Kept free on the iPhone while something is prepared, which takes its size once more. */
const SPARE = 1.5e9;
const ARRIVED = ['received', 'cleared', 'missing'];

export interface Waiting {
  owner: string;
  ref: Pick<MediaRef, 'kind' | 'path' | 'takenAt' | 'addedAt' | 'duration'>;
  id: string;
  name: string;
  /** From before this version: a few at a time, after everything new. */
  old?: true;
  /** Waiting to go, on its way, or on the Pixel, waiting for Google Photos. */
  step: 'here' | 'moving' | 'there';
  since: number;
  /** How often it had to begin again, and why it cannot go. */
  again?: number;
  problem?: string;
  /** Taken out of the journal when it was already on its way. */
  gone?: true;
}

interface State {
  items: Record<string, Waiting>;
  /** Months still to look through for files from before, newest first. Undefined until that has begun. */
  back?: string[];
  asked: number;
  /** When something last arrived in Google Photos. */
  last: number;
}

export interface JournalSide {
  /** The media of a month's days, or of a year ('2026'), read from the journal. */
  mediaIn(place: string): Promise<{ owner: string; ref: MediaRef }[]>;
  /** Every month and year with media, newest first. */
  places(): Promise<string[]>;
  /** Writes the name in Google Photos into the journal and waits until it is on the disk. False when the file is no longer linked. */
  confirm(owner: string, path: string, name: string): Promise<boolean>;
  title(owner: string, ref: Waiting['ref']): [string, string];
}

/** 2026-11-19T14:32:05, a local time, as milliseconds. */
const msOf = (ref: Waiting['ref']) => {
  const t = Date.parse(ref.takenAt ?? ref.addedAt ?? '');
  const n = Number.isNaN(t) ? Date.parse(`${/\d{4}-\d{2}-\d{2}/.exec(ref.path)?.[0]}T12:00:00`) : t;
  return Number.isNaN(n) ? Date.now() : n;
};
/** Letters, digits and dashes only, at most 64: what the Pixel takes for an id. */
const idOf = (file: string) => {
  let h = 0xcbf29ce484222325n;
  for (const c of file) h = ((h ^ BigInt(c.codePointAt(0)!)) * 0x100000001b3n) & 0xffffffffffffffffn;
  const place = file.replace(/\/media\/.*/, '').replace(/^\d{4}\/(?=\d)/, '');
  return `${place}-${h.toString(16)}`;
};

export class Sender {
  private state: Promise<State> | null = null;
  private running: Promise<void> | null = null;
  private once = false;

  constructor(
    private store: Store,
    private native: NativeMedia,
    private journal: JournalSide,
    private pairing: () => Promise<Pairing | null>,
    private now: () => number = Date.now,
    private changed: () => void = () => undefined,
  ) {}

  private open(): Promise<State> {
    return (this.state ??= (async () => {
      try {
        const s = JSON.parse((await this.store.readText(STATE)) ?? '') as State;
        if (s.items) return s;
      } catch {
        // None yet, or half written: the journal itself says what has not arrived.
      }
      return { items: {}, asked: 0, last: this.now() };
    })());
  }
  private async save(s: State): Promise<void> {
    await this.store.writeText(STATE, JSON.stringify(s));
    this.changed();
  }

  async waiting(): Promise<Waiting[]> {
    return Object.values((await this.open()).items).filter((i) => !i.gone);
  }
  /** Everything from before is on its way or done. */
  async lookedBack(): Promise<boolean> {
    return (await this.open()).back?.length === 0;
  }
  /** How many have waited in vain for a week. */
  async late(): Promise<number> {
    const s = await this.open();
    const week = this.now() - 7 * DAY;
    return Object.values(s.items).filter((i) => !i.gone && Math.max(i.since, i.old ? s.last : 0) < week).length;
  }

  private put(s: State, owner: string, ref: MediaRef, old: boolean): void {
    const file = mediaFile(owner, ref.path);
    if (s.items[file]) return;
    const taken = new Set(Object.values(s.items).map((i) => stemOf(i.name)));
    let n = 0;
    while (taken.has(stemOf(googleName(ref, n)))) n++;
    const { kind, path, takenAt, addedAt, duration } = ref;
    s.items[file] = {
      owner,
      ref: { kind, path, takenAt, addedAt, duration },
      id: idOf(file),
      name: googleName(ref, n),
      ...(old ? { old: true as const } : {}),
      step: 'here',
      since: this.now(),
    };
  }

  /** Something was added to a day or a year. */
  async added(owner: string, ref: MediaRef): Promise<void> {
    if (!isLarge(ref)) return;
    const s = await this.open();
    this.put(s, owner, ref, false);
    await this.save(s);
    void this.run();
  }

  /** Something was taken out. What has not left the phone never goes; what has, stays in Google Photos. */
  async removed(owner: string, path: string): Promise<void> {
    const s = await this.open();
    const file = mediaFile(owner, path);
    const i = s.items[file];
    if (!i) return;
    if (i.step === 'moving' && !(await this.native.cancel(i.id))) i.gone = true;
    else delete s.items[file];
    await this.save(s);
  }

  /** The small picture of a photo or video, made once. */
  async thumbnail(owner: string, ref: Pick<MediaRef, 'kind' | 'path'>): Promise<boolean> {
    if (!hasThumb(ref)) return true;
    const file = thumbFile(owner, ref);
    if (this.store.exists(file)) return true;
    const large = mediaFile(owner, ref.path);
    if (!this.store.exists(large)) return false;
    const tmp = `.out/${idOf(large)}.jpg`;
    await this.native.thumbnail(this.store.uri(large), this.store.uri(tmp), THUMB_EDGE, ref.kind === 'video');
    await this.store.importFile(this.store.uri(tmp), file);
    await this.store.remove(tmp);
    return true;
  }

  /** Does what can be done now. Called when the app opens, when something was added, and when something has arrived. */
  run(): Promise<void> {
    if (this.running) {
      this.once = true;
      return this.running;
    }
    return (this.running = (async () => {
      do {
        this.once = false;
        await this.pass();
      } while (this.once);
    })().finally(() => (this.running = null)));
  }

  private async pass(): Promise<void> {
    const s = await this.open();
    await this.lookBack(s);
    const pairing = await this.pairing();
    if (!pairing) return;
    await this.native.start(pairing);
    await this.arrivals(s, pairing);
    await this.ask(s, pairing);
    await this.sendMore(s);
  }

  /** Files from before this version, one month after the other, so that a long journal is never gone through at once. */
  private async lookBack(s: State): Promise<void> {
    s.back ??= await this.journal.places();
    while (s.back.length && Object.values(s.items).filter((i) => i.old && i.step === 'here').length < 10) {
      const place = s.back[0];
      for (const { owner, ref } of await this.journal.mediaIn(place)) {
        const file = mediaFile(owner, ref.path);
        if (!isLarge(ref) || ref.photos || s.items[file] || !this.store.exists(file)) continue;
        await this.thumbnail(owner, ref).catch(() => false);
        this.put(s, owner, ref, true);
      }
      s.back.shift();
      await this.save(s);
    }
  }

  private async arrivals(s: State, pairing: Pairing): Promise<void> {
    const sending = new Map((await this.native.sending()).map((x) => [x.id, x]));
    let any = false;
    for (const [file, i] of Object.entries(s.items)) {
      if (i.step !== 'moving') continue;
      const x = sending.get(i.id);
      if (x && x.left && !x.problem) continue;
      // Nothing is left to send, it was refused, or its parts are lost: the Pixel knows how it stands.
      let state = x?.state ?? '';
      if (!ARRIVED.includes(state)) {
        const a = await this.native.ask(pairing, 'GET', `/v1/items/${i.id}`, '');
        if (a.code !== 200 && a.code !== 404) continue;
        state = a.code === 200 ? String((JSON.parse(a.body) as { state?: string }).state) : '';
        if (state === 'publishing') continue;
      }
      any = true;
      if (ARRIVED.includes(state)) {
        i.step = 'there';
        // Asked about at the next daily question, not at once: Google Photos takes hours.
        delete i.problem;
      } else this.again(file, i, x?.problem ?? '');
      await this.native.forget(x?.id ?? i.id);
      if (i.gone) delete s.items[file];
    }
    if (any) await this.save(s);
  }

  /** From the start, under an id of its own, since the Pixel knows the old one with other contents. */
  private again(file: string, i: Waiting, problem: string): void {
    i.again = (i.again ?? 0) + 1;
    i.id = `${idOf(file)}-${i.again + 1}`;
    i.step = 'here';
    if (i.again >= 5) i.problem = problem || 'The Pixel did not keep it.';
  }

  /** Once a day, about the files on the Pixel only. Also tells Photo Bridge that all is well here. */
  private async ask(s: State, pairing: Pairing): Promise<void> {
    if (this.now() - s.asked < 20 * HOUR) return;
    const items = Object.values(s.items);
    const health = { waiting: items.length, failed: items.filter((i) => i.problem).length, problem: '' };
    if ((await this.native.ask(pairing, 'POST', '/v1/health', JSON.stringify(health))).code !== 200) return;
    const there = Object.entries(s.items).filter(([, i]) => i.step === 'there');
    if (there.length) {
      const list = async (state: string) => {
        const a = await this.native.ask(pairing, 'GET', `/v1/items?state=${state}`, '');
        if (a.code !== 200) throw new Error('no answer');
        return new Set((JSON.parse(a.body) as { id: string }[]).map((x) => x.id));
      };
      try {
        // The short list: what is still on the Pixel. Only what is no longer in it has a new answer.
        const still = await list('received');
        const moved = there.filter(([, i]) => !still.has(i.id));
        const cleared = moved.length > 5 ? await list('cleared') : null;
        for (const [file, i] of moved) {
          let state = cleared?.has(i.id) ? 'cleared' : '';
          if (!state) {
            const a = await this.native.ask(pairing, 'GET', `/v1/items/${i.id}`, '');
            if (a.code === 200) state = String((JSON.parse(a.body) as { state?: string }).state);
            else if (a.code === 404) state = 'missing';
            else throw new Error('no answer');
          }
          if (state === 'cleared') await this.arrived(s, file, i);
          else if (state === 'missing') this.again(file, i, '');
        }
      } catch {
        await this.save(s);
        return;
      }
    }
    s.asked = this.now();
    await this.save(s);
  }

  /** Google Photos has it. First the journal says so, on the disk; only then the large copy goes. */
  private async arrived(s: State, file: string, i: Waiting): Promise<void> {
    if (!i.gone) {
      if (!(await this.thumbnail(i.owner, i.ref).catch(() => false))) return;
      if (await this.journal.confirm(i.owner, i.ref.path, i.name)) await this.store.remove(file);
    }
    delete s.items[file];
    s.last = this.now();
    await this.save(s);
  }

  private async sendMore(s: State): Promise<void> {
    const all = Object.entries(s.items);
    const moving = all.filter(([, i]) => i.step === 'moving');
    let left = MOVING - moving.length;
    let old = MOVING_OLD - moving.filter(([, i]) => i.old).length;
    for (const [file, i] of all.sort(([, a], [, b]) => Number(!!a.old) - Number(!!b.old))) {
      if (left <= 0) return;
      if (i.step !== 'here' || i.problem || i.gone || (i.old && old <= 0)) continue;
      if (!this.store.exists(file)) {
        delete s.items[file];
        await this.save(s);
        continue;
      }
      if (this.native.free() < SPARE) return;
      const film = `.out/${i.id}.mp4`;
      try {
        await this.thumbnail(i.owner, i.ref).catch(() => false);
        let source = this.store.uri(file);
        if (i.ref.kind === 'audio') {
          await this.native.recordingToVideo(
            source,
            this.store.uri(film),
            ...this.journal.title(i.owner, i.ref),
            msOf(i.ref),
          );
          source = this.store.uri(film);
        }
        // Taken out of the journal while it was being prepared.
        if (!s.items[file]) continue;
        // Noted before it leaves: if the app is closed now, the Pixel is asked about it, and it is not sent anew.
        i.step = 'moving';
        await this.save(s);
        await this.native.send(source, {
          id: i.id,
          name: i.name,
          album: ALBUM,
          created: msOf(i.ref),
          backlog: !!i.old,
        });
        left--;
        if (i.old) old--;
      } catch (e) {
        i.step = 'here';
        i.again = (i.again ?? 0) + 1;
        if (i.again >= 5) i.problem = String(e instanceof Error ? e.message : e);
        await this.save(s);
      } finally {
        if (this.store.exists(film)) await this.store.remove(film).catch(() => undefined);
      }
    }
  }

  /** Tries again what could not go. */
  async retry(): Promise<void> {
    const s = await this.open();
    for (const [file, i] of Object.entries(s.items))
      if (i.problem) {
        delete i.problem;
        this.again(file, i, '');
      }
    s.asked = 0;
    await this.save(s);
    await this.run();
  }

  /** This phone is no longer known to the Pixel, or gets a new key: what was on its way begins anew. */
  async reset(): Promise<void> {
    const s = await this.open();
    await this.native.stop();
    for (const i of Object.values(s.items)) if (i.step === 'moving') i.step = 'here';
    s.asked = 0;
    await this.save(s);
  }
}

/** The invitation Photo Bridge makes: a web page's address with everything after the #, or the link inside it. */
export function readInvitation(text: string): Pairing | null {
  const q = /(?:#|photobridge:\/\/join\/?\?)([^\s#]+)/.exec(text)?.[1];
  if (!q) return null;
  const of = (k: string) => {
    const v = new RegExp(`(?:^|&)${k}=([^&]*)`).exec(q)?.[1];
    return v ? decodeURIComponent(v) : '';
  };
  const p = { relay: of('u'), relayKey: of('r'), secret: of('k') };
  return /^(https:\/\/[^/]|http:\/\/127\.0\.0\.1:)/.test(p.relay) && p.relayKey && /^[0-9a-f]{64}$/.test(p.secret)
    ? p
    : null;
}
