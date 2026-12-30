import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import { create } from 'zustand';

import { formatLong } from '../domain/dates';
import type { MediaRef } from '../domain/types';
import { FileStore } from '../storage/file-store';
import { flushWrites, useJournal } from '../state/journal';
import { noteChange, retireOldFolder } from '../sync/scheduler';
import { nativeMedia, type Pairing } from './native';
import { readInvitation, Sender, type JournalSide } from './sender';

interface PhotosState {
  connected: boolean;
  /** Not yet in Google Photos. */
  waiting: number;
  /** For more than a week. */
  late: number;
  problems: { name: string; problem: string }[];
}
export const usePhotos = create<PhotosState>()(() => ({ connected: false, waiting: 0, late: 0, problems: [] }));

const KEY = 'photos.pairing';
/** Readable after the first unlock since restart, as for Drive. */
const KEYCHAIN: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
let paired: Promise<Pairing | null> | undefined;
const pairing = () => (paired ??= SecureStore.getItemAsync(KEY).then((t) => (t ? (JSON.parse(t) as Pairing) : null)));

const isYear = (place: string) => /^\d{4}$/.test(place);
const journal: JournalSide = {
  async places() {
    const { lines, years } = useJournal.getState();
    const months = Object.keys(lines).filter((m) => lines[m].m);
    return [...months, ...Object.keys(years).filter((y) => years[y].media.length)].sort().reverse();
  },
  async mediaIn(place) {
    if (!isYear(place)) await useJournal.getState().need(place);
    const s = useJournal.getState();
    if (isYear(place)) return (s.years[place]?.media ?? []).map((ref) => ({ owner: place, ref }));
    return Object.values(s.days)
      .filter((d) => d.date.startsWith(place))
      .flatMap((d) => d.media.map((ref) => ({ owner: d.date, ref })));
  },
  async confirm(owner, path, name) {
    if (!isYear(owner)) await useJournal.getState().need(owner);
    const s = useJournal.getState();
    const has = (isYear(owner) ? s.years[owner]?.media : s.days[owner]?.media)?.some((m) => m.path === path);
    if (!has) return false;
    const mark = (list: MediaRef[]) => list.map((m) => (m.path === path ? { ...m, photos: name } : m));
    if (isYear(owner)) s.updateYear(owner, (y) => void (y.media = mark(y.media)));
    else s.updateDay(owner, (d) => void (d.media = mark(d.media)));
    await flushWrites();
    if (useJournal.getState().saveError) throw new Error('The journal could not be written.');
    return true;
  },
  title(owner, ref) {
    const time = /T(\d{2}:\d{2})/.exec(ref.takenAt ?? ref.addedAt ?? '')?.[1];
    const day = isYear(owner) ? owner : formatLong(owner);
    return [day, time ? `Recording, ${time}` : 'Recording'];
  },
};

/** Thumbnails belong to the copy in Drive: their coming is noted like any change. */
const sender = nativeMedia
  ? new Sender(new FileStore((path) => noteChange(path)), nativeMedia, journal, pairing, Date.now, () => void refresh())
  : null;

async function refresh(): Promise<void> {
  if (!sender) return;
  const [connected, waiting, late] = await Promise.all([pairing(), sender.waiting(), sender.late()]);
  usePhotos.setState({
    connected: !!connected,
    waiting: waiting.length,
    late,
    problems: waiting.filter((w) => w.problem).map((w) => ({ name: w.name, problem: w.problem! })),
  });
  // The two-way folder of before may go once nothing in it is only there.
  if (connected && !waiting.length && (await sender.lookedBack())) void retireOldFolder().catch(() => undefined);
}

export const mediaAdded = (owner: string, ref: MediaRef) => void sender?.added(owner, ref).catch(() => undefined);
export const mediaRemoved = (owner: string, path: string) => void sender?.removed(owner, path).catch(() => undefined);
export const makeThumbnail = async (owner: string, ref: MediaRef) =>
  sender ? sender.thumbnail(owner, ref).catch(() => false) : false;
export const sendAgain = () => sender?.retry() ?? Promise.resolve();

/** Starts with the app, once its first page is there. */
export function startPhotos(): () => void {
  if (!sender || !nativeMedia) return () => undefined;
  const go = () => void sender.run().catch(() => undefined);
  void refresh();
  const first = setTimeout(go, 3000);
  const app = AppState.addEventListener('change', (s) => s === 'active' && go());
  const news = nativeMedia.addListener('onChange', go);
  return () => {
    clearTimeout(first);
    app.remove();
    news.remove();
  };
}

/** Uses the invitation once. The new key is kept before it is sent, so if the answer is lost the same one works again. */
export async function connectPhotos(text: string): Promise<void> {
  if (!nativeMedia || !sender) throw new Error('This build cannot send photos.');
  const guest = readInvitation(text);
  if (!guest) throw new Error('This is not an invitation from Photo Bridge. Copy the whole link.');
  const NEXT = 'photos.next';
  let secret = await SecureStore.getItemAsync(NEXT);
  if (!secret) {
    secret = [...getRandomBytes(32)].map((b) => b.toString(16).padStart(2, '0')).join('');
    await SecureStore.setItemAsync(NEXT, secret, KEYCHAIN);
  }
  const a = await nativeMedia.ask(guest, 'POST', '/v1/join', JSON.stringify({ key: secret }));
  if (a.code === 0) throw new Error('The Pixel did not answer. Try again in a moment.');
  if (a.code !== 200) throw new Error('This invitation has run out or was used already. Make a new one.');
  await sender.reset();
  const mine = { ...guest, secret };
  await SecureStore.setItemAsync(KEY, JSON.stringify(mine), KEYCHAIN);
  await SecureStore.deleteItemAsync(NEXT);
  paired = Promise.resolve(mine);
  await refresh();
  void sender.run().catch(() => undefined);
}

export async function disconnectPhotos(): Promise<void> {
  await sender?.reset();
  await SecureStore.deleteItemAsync(KEY);
  paired = Promise.resolve(null);
  await refresh();
}
