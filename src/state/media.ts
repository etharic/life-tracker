import { File } from 'expo-file-system';

import { currentZone } from '../domain/dates';
import { mediaTime, type MediaRef } from '../domain/types';
import { mediaFile } from '../format/paths';
import { hasThumb, PREFIX, stemOf, thumbFile } from '../photos/names';
import { makeThumbnail, mediaAdded, mediaRemoved } from '../photos/service';
import { journalStore, useJournal } from './journal';
import { offerUndo } from './undo';

/**
 * What a photo or recording belongs to: a day (its date, 2026-11-19) or a year's defining moment
 * (the year, 2026). Day media lives in the month folder, a year's in the year folder.
 */
export type MediaOwner = string;

export function isYearOwner(owner: MediaOwner): boolean {
  return /^\d{4}$/.test(owner);
}

function mediaOf(owner: MediaOwner): MediaRef[] {
  const s = useJournal.getState();
  return (isYearOwner(owner) ? s.years[owner]?.media : s.days[owner]?.media) ?? [];
}

function setMedia(owner: MediaOwner, fn: (media: MediaRef[]) => MediaRef[]): void {
  const s = useJournal.getState();
  if (isYearOwner(owner)) s.updateYear(owner, (y) => void (y.media = fn(y.media)));
  else s.updateDay(owner, (d) => void (d.media = fn(d.media)));
}

/** 2026-11-19T14:32:05, the local time on the phone. */
export function localStamp(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** The time a photo was taken, from its EXIF ("2026:11:19 14:32:05"), or undefined. */
export function exifTime(exif: Record<string, unknown> | null | undefined): string | undefined {
  const raw = exif?.DateTimeOriginal ?? exif?.DateTimeDigitized ?? exif?.DateTime;
  const m = typeof raw === 'string' ? /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(raw) : null;
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : undefined;
}

/** Where the photo was taken, as its EXIF offset from UTC ("+09:00"), or undefined. */
export function exifOffset(exif: Record<string, unknown> | null | undefined): string | undefined {
  const raw = exif?.OffsetTimeOriginal ?? exif?.OffsetTimeDigitized ?? exif?.OffsetTime;
  return typeof raw === 'string' && /^[+-]\d{2}:\d{2}$/.test(raw.trim()) ? raw.trim() : undefined;
}

/** A document's own name, safe as part of a file name. */
function safeName(name: string): string {
  return name
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

/**
 * media/LifeTracker_2026-11-19_14-32-05.jpg: named by when it was taken, and as it will be named in Google Photos. A
 * document keeps its own name after the time. Never reuses a name: a second file in the same second gets -2.
 */
export function mediaName(owner: MediaOwner, when: string, ext: string, label?: string): string {
  const used = new Set(mediaOf(owner).map((m) => stemOf(m.path)));
  const stem = `${label == null ? PREFIX : ''}${when.replace('T', '_').replace(/:/g, '-')}${label ? ` ${label}` : ''}`;
  for (let n = 1; ; n++) {
    const name = `${stem}${n > 1 ? `-${n}` : ''}`;
    const taken = ['jpg', 'heic', 'mov', 'mp4', 'm4a', ext].some((e) =>
      journalStore().exists(mediaFile(owner, `media/${name}.${e}`)),
    );
    if (!used.has(name) && !taken) return `media/${name}.${ext}`;
  }
}

/** Adds an attachment in its place in time: a day's attachments are kept oldest first. */
async function attach(owner: MediaOwner, ref: MediaRef): Promise<MediaRef> {
  await makeThumbnail(owner, ref);
  setMedia(owner, (list) => [...list, ref].sort(byTime));
  mediaAdded(owner, ref);
  return ref;
}

function sizeOf(uri: string): number | undefined {
  try {
    const f = new File(uri);
    return f.exists ? f.size : undefined;
  } catch {
    return undefined;
  }
}

const extOf = (name: string, fallback: string) =>
  (/\.([a-z0-9]{1,5})(?:\?|$)/i.exec(name)?.[1] ?? fallback).toLowerCase();

export interface PickedPhoto {
  uri: string;
  width: number;
  height: number;
  exif?: Record<string, unknown> | null;
  fileName?: string | null;
  /** Taken just now with the camera in the app. */
  justTaken?: boolean;
}

/** Keeps the photo exactly as it is, in full quality, next to its day or year file, and links it. */
export async function addPhoto(owner: MediaOwner, photo: PickedPhoto): Promise<MediaRef> {
  const added = localStamp();
  const taken = exifTime(photo.exif) ?? (photo.justTaken ? added : undefined);
  const offset = exifOffset(photo.exif);
  const rel = mediaName(owner, taken ?? added, extOf(photo.uri, 'jpg'));
  await journalStore().importFile(photo.uri, mediaFile(owner, rel));
  return attach(owner, {
    kind: 'photo',
    path: rel,
    ...(taken ? { takenAt: taken } : {}),
    addedAt: added,
    zone: currentZone(),
    ...(offset ? { takenOffset: offset } : {}),
    ...(photo.fileName ? { name: photo.fileName } : {}),
    size: sizeOf(photo.uri),
    width: photo.width,
    height: photo.height,
  });
}

/** Stores an audio file exactly as received (m4a etc.); a voice note recorded now is taken now. */
export async function addAudio(
  owner: MediaOwner,
  file: { uri: string; name: string; duration?: number; recorded?: boolean },
): Promise<MediaRef> {
  const added = localStamp();
  const rel = mediaName(owner, added, extOf(file.name, 'm4a'));
  const size = sizeOf(file.uri);
  await journalStore().importFile(file.uri, mediaFile(owner, rel));
  return attach(owner, {
    kind: 'audio',
    path: rel,
    ...(file.recorded ? { takenAt: added } : { name: file.name }),
    addedAt: added,
    zone: currentZone(),
    ...(size != null ? { size } : {}),
    ...(file.duration ? { duration: Math.round(file.duration * 10) / 10 } : {}),
  });
}

/** Stores a video exactly as received (.mov or .mp4) next to its day. */
export async function addVideo(
  owner: MediaOwner,
  file: {
    uri: string;
    /** Milliseconds, as the picker gives it. */
    duration?: number | null;
    width?: number;
    height?: number;
    fileName?: string | null;
    fileSize?: number;
    justTaken?: boolean;
  },
): Promise<MediaRef> {
  const added = localStamp();
  const taken = file.justTaken ? added : undefined;
  const rel = mediaName(owner, taken ?? added, extOf(file.uri, 'mov'));
  const size = file.fileSize ?? sizeOf(file.uri);
  await journalStore().importFile(file.uri, mediaFile(owner, rel));
  return attach(owner, {
    kind: 'video',
    path: rel,
    ...(taken ? { takenAt: taken } : {}),
    addedAt: added,
    zone: currentZone(),
    ...(file.fileName ? { name: file.fileName } : {}),
    ...(size != null ? { size } : {}),
    ...(file.width ? { width: file.width, height: file.height } : {}),
    ...(file.duration ? { duration: Math.round(file.duration / 100) / 10 } : {}),
  });
}

/** Stores a document from Files (a PDF, a ticket, a letter) as it is, under its own name. */
export async function addDocument(
  owner: MediaOwner,
  file: { uri: string; name: string; size?: number | null },
): Promise<MediaRef> {
  const added = localStamp();
  const rel = mediaName(owner, added, extOf(file.name, 'pdf'), safeName(file.name));
  await journalStore().importFile(file.uri, mediaFile(owner, rel));
  return attach(owner, {
    kind: 'document',
    path: rel,
    addedAt: added,
    zone: currentZone(),
    name: file.name,
    ...(file.size ? { size: file.size } : {}),
  });
}

const byTime = (a: MediaRef, b: MediaRef) => (mediaTime(a) < mediaTime(b) ? -1 : mediaTime(a) > mediaTime(b) ? 1 : 0);
const WORD: Record<MediaRef['kind'], string> = {
  photo: 'Photo',
  video: 'Video',
  audio: 'Recording',
  document: 'Document',
};

/** Taken off its day at once; its files only go when it can no longer be taken back. */
export async function removeMedia(owner: MediaOwner, ref: MediaRef): Promise<void> {
  setMedia(owner, (m) => m.filter((x) => x.path !== ref.path));
  const files = [mediaFile(owner, ref.path), ...(hasThumb(ref) ? [thumbFile(owner, ref)] : [])];
  await noteGoing(owner, ref.path, files);
  offerUndo(
    `${WORD[ref.kind]} removed`,
    () => {
      setMedia(owner, (m) => (m.some((x) => x.path === ref.path) ? m : [...m, ref].sort(byTime)));
      void forgetGoing(files);
    },
    () => {
      mediaRemoved(owner, ref.path);
      void letGo(files);
    },
  );
}

/**
 * Files on their way out, noted on the phone: with the app gone before the few seconds are over,
 * the next start finishes the removal.
 */
const GOING = '.removed.json';
type Going = Record<string, { owner: MediaOwner; path: string }>;
let going: Going = {};
let noting: Promise<void> = Promise.resolve();
const saveGoing = () =>
  (noting = noting.then(() => journalStore().writeText(GOING, JSON.stringify(going))).catch(() => undefined));

function noteGoing(owner: MediaOwner, path: string, files: string[]): Promise<void> {
  going = { ...going, ...Object.fromEntries(files.map((f) => [f, { owner, path }])) };
  return saveGoing();
}
function forgetGoing(files: string[]): Promise<void> {
  going = Object.fromEntries(Object.entries(going).filter(([f]) => !files.includes(f)));
  return saveGoing();
}
async function letGo(files: string[]): Promise<void> {
  for (const f of files) await journalStore().remove(f);
  await forgetGoing(files);
}

/** At the start: what was removed just before the app was closed. A file its day still names stays. */
export async function finishRemovals(): Promise<void> {
  let left: Going = {};
  try {
    left = JSON.parse((await journalStore().readText(GOING)) ?? '{}') as Going;
  } catch {
    return;
  }
  for (const [file, { owner, path }] of Object.entries(left)) {
    if (!isYearOwner(owner)) await useJournal.getState().need(owner);
    const named = mediaOf(owner).some((m) => m.path === path) || sealedPath(owner) === path;
    if (!named) {
      mediaRemoved(owner, path);
      await journalStore().remove(file);
    }
  }
  if (Object.keys(left).length) await saveGoing();
}
const sealedPath = (owner: MediaOwner) => useJournal.getState().years[owner]?.sealedNote?.path;

/** The same for the sealed voice note of a year. */
export async function removeSealedNote(year: string): Promise<void> {
  const note = useJournal.getState().years[year]?.sealedNote;
  if (!note) return;
  useJournal.getState().updateYear(year, (y) => void (y.sealedNote = null));
  const files = [mediaFile(year, note.path)];
  await noteGoing(year, note.path, files);
  offerUndo(
    'Sealed note removed',
    () => {
      useJournal.getState().updateYear(year, (y) => void (y.sealedNote ??= note));
      void forgetGoing(files);
    },
    // A new one recorded meanwhile has the same file name: that one stays.
    () => (sealedPath(year) === note.path ? void forgetGoing(files) : void letGo(files)),
  );
}

export function mediaUri(owner: MediaOwner, ref: Pick<MediaRef, 'path'>): string {
  return journalStore().uri(mediaFile(owner, ref.path));
}
/** Whether the large file is still on this phone. */
export function isHere(owner: MediaOwner, ref: Pick<MediaRef, 'path'>): boolean {
  return journalStore().exists(mediaFile(owner, ref.path));
}
/** The small picture, or the large one while there is no small one yet. Null when there is neither. */
export function smallUri(owner: MediaOwner, ref: MediaRef): string | null {
  const thumb = thumbFile(owner, ref);
  if (journalStore().exists(thumb)) return journalStore().uri(thumb);
  return ref.kind === 'photo' && isHere(owner, ref) ? mediaUri(owner, ref) : null;
}
