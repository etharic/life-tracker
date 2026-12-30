import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import JSZip from 'jszip';

import type { DayEntry, MediaRef } from '../domain/types';
import { mediaFile, README, VIEWER } from '../format/paths';
import { READABLE, readableMonth } from '../format/readable';
import { readmeText } from '../format/readme';
import { flushWrites, journalStore, readYear, settleNow, useJournal } from '../state/journal';
import type { JournalData } from '../storage/load';
import { bookNote } from '../domain/book-rules';
import { misogiFor } from '../domain/misogi';
import { bookHtml } from './book';
import { viewerHtml } from './viewer';

const TEXT_EXT = /\.(md|txt|html|json|csv)$/i;
/** The journal's own text files. Documents in a media folder are carried as they are, like photos. */
const TEXT = { test: (path: string) => TEXT_EXT.test(path) && !/(^|\/)media\//.test(path) };

function cacheFile(name: string): File {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  return f;
}

/** The whole journal, every year of it. Held only while a copy is being made. */
async function everything(): Promise<Pick<JournalData, 'days' | 'months'>> {
  const s = useJournal.getState();
  const out = { days: {} as JournalData['days'], months: {} as JournalData['months'] };
  for (const y of [
    ...new Set(
      Object.keys(s.lines)
        .concat(Object.keys(s.counts))
        .map((m) => m.slice(0, 4)),
    ),
  ]) {
    const got = await yearOf(y);
    Object.assign(out.days, got.days);
    Object.assign(out.months, got.months);
  }
  return out;
}

/** One year whole: its older months from the summary, and the newest from the store. */
async function yearOf(year: string): Promise<Pick<JournalData, 'days' | 'months'>> {
  await settleNow();
  const got = await readYear(year);
  const s = useJournal.getState();
  for (const [d, v] of Object.entries(s.days)) if (d.startsWith(year)) got.days[d] = v;
  for (const [m, v] of Object.entries(s.months)) if (m.startsWith(year) && !v.brief) got.months[m] = v;
  return got;
}

/** Writes README.txt and viewer.html into the Journal folder, fresh. */
export async function refreshReadmeAndViewer(all: Pick<JournalData, 'days' | 'months'>): Promise<void> {
  const s = useJournal.getState();
  const store = journalStore();
  await store.writeText(README, readmeText(s.settings.noteToReaders));
  await store.writeText(
    VIEWER,
    viewerHtml({
      days: Object.values(all.days),
      months: Object.values(all.months),
      years: Object.values(s.years),
      note: s.settings.noteToReaders,
      generated: s.today,
    }),
  );
}

export type BackupKind = 'text' | 'full';

/**
 * Records a backup the owner confirmed as saved somewhere off the phone. The share sheet closes the
 * same way whether a copy was saved, cancelled or kept on the phone, so it never counts by itself.
 */
export function confirmBackup(kind: BackupKind) {
  const today = useJournal.getState().today;
  useJournal.getState().updateSettings((s) => {
    s.lastBackup = today;
    if (kind === 'full') s.lastFullBackup = today;
  });
}

/**
 * One ZIP of the Journal folder, viewer.html and README.txt included, and a readable Markdown copy
 * of every month in Readable/. The text ZIP holds every
 * written file and leaves out photos, audio and video, so it stays small and never needs the
 * memory the media would.
 */
export async function exportZip(kind: BackupKind, onProgress?: (pct: number) => void): Promise<void> {
  const out = await buildZip(kind, onProgress);
  await Sharing.shareAsync(out.uri, {
    mimeType: 'application/zip',
    UTI: 'public.zip-archive',
    dialogTitle: 'Save the journal',
  });
}

/**
 * Builds the ZIP in the cache folder and returns it (the share sheet and the Drive backups both
 * use it). `skipArchive` leaves out Archive/, the pre-1.39 Markdown that never changes again.
 */
export async function buildZip(
  kind: BackupKind,
  onProgress?: (pct: number) => void,
  opts: { skipArchive?: boolean; name?: string } = {},
): Promise<File> {
  await flushWrites();
  const all = await everything();
  await refreshReadmeAndViewer(all);
  const store = journalStore();
  const zip = new JSZip();
  const root = zip.folder('Journal')!;
  const files = await store.list();
  // A readable copy beside the JSON: one Markdown page per month, linking its photos and files.
  for (const month of [...new Set(Object.keys(all.days).map((d) => d.slice(0, 7)))].sort())
    root.file(`${READABLE}/${month}.md`, readableMonth(month, Object.values(all.days)));
  for (const f of files) {
    if (opts.skipArchive && f.path.startsWith('Archive/')) continue;
    if (kind === 'text' && !TEXT.test(f.path)) continue;
    if (TEXT.test(f.path)) {
      root.file(f.path, (await store.readText(f.path)) ?? '');
    } else {
      // Photos and audio are already compressed: store them as they are.
      root.file(f.path, (await store.readBase64(f.path)) ?? '', { base64: true, compression: 'STORE' });
    }
  }
  const b64 = await zip.generateAsync(
    { type: 'base64', compression: 'DEFLATE', compressionOptions: { level: 6 } },
    (m) => onProgress?.(m.percent),
  );
  const out = cacheFile(opts.name ?? `Journal-${kind === 'text' ? 'writing-' : ''}${useJournal.getState().today}.zip`);
  out.create();
  await out.write(b64, { encoding: 'base64' });
  return out;
}

/** Every photo of the year as a small inline JPEG, keyed by day and path. */
async function bookPhotos(days: DayEntry[]): Promise<Map<string, string>> {
  const store = journalStore();
  const photos = new Map<string, string>();
  for (const d of days) {
    for (const m of d.media) {
      if (m.kind !== 'photo') continue;
      try {
        // Small enough that a year of photos stays light for the page that draws the PDF.
        const img = await ImageManipulator.manipulate(store.uri(mediaFile(d.date, m.path)))
          .resize({ width: 800, height: null })
          .renderAsync();
        const saved = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.65, base64: true });
        if (saved.base64) photos.set(`${d.date}/${m.path}`, `data:image/jpeg;base64,${saved.base64}`);
      } catch {
        // A photo that cannot be read is left out of the book; the file itself is untouched.
      }
    }
  }
  return photos;
}

function bookInput(year: string, all: Pick<JournalData, 'days' | 'months'>, photos: Map<string, string>) {
  const s = useJournal.getState();
  return {
    year,
    misogi: misogiFor(s.years, year),
    openedNote: bookNote(s.years, year, s.today),
    days: Object.values(all.days),
    months: Object.values(all.months),
    yearRec: s.years[year],
    note: s.settings.noteToReaders,
    photo: (d: DayEntry, path: string) => photos.get(`${d.date}/${path}`),
  };
}

const MIME: Record<string, string> = {
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  aac: 'audio/aac',
  wav: 'audio/wav',
  caf: 'audio/x-caf',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  mov: 'video/quicktime',
  m4v: 'video/x-m4v',
};

function mimeOf(m: MediaRef): string {
  const ext = (/\.([a-z0-9]+)$/i.exec(m.path)?.[1] ?? '').toLowerCase();
  if (ext === 'mp4') return m.kind === 'video' ? 'video/mp4' : 'audio/mp4';
  return MIME[ext] ?? (m.kind === 'video' ? 'video/mp4' : 'audio/mp4');
}

/** One file larger than this is left out of the book with sound (the phone builds it in memory). */
const MAX_FILE = 80 * 1024 * 1024;
/** And the whole book stops taking more past this. */
const MAX_TOTAL = 300 * 1024 * 1024;

/**
 * The yearly book with sound and video: the same pages as one HTML file that opens in any browser
 * and plays each voice note and video in place. A file too large to carry is named instead.
 */
export async function exportBookWithSound(year: string): Promise<void> {
  await flushWrites();
  const store = journalStore();
  const all = await yearOf(year);
  const photos = await bookPhotos(Object.values(all.days));
  const sounds = new Map<string, string>();
  let total = 0;
  for (const d of Object.values(all.days)) {
    for (const m of d.media) {
      if (m.kind !== 'audio' && m.kind !== 'video') continue;
      const path = mediaFile(d.date, m.path);
      const size = new File(store.uri(path)).size ?? 0;
      if (!size || size > MAX_FILE || total + size > MAX_TOTAL) continue;
      const b64 = await store.readBase64(path);
      if (!b64) continue;
      total += size;
      sounds.set(`${d.date}/${m.path}`, `data:${mimeOf(m)};base64,${b64}`);
    }
  }
  // The note sealed a year ago, only in the book of the year it opens, and only from that day.
  const opened = bookNote(useJournal.getState().years, year, useJournal.getState().today);
  let noteSound: string | undefined;
  if (opened) {
    const path = mediaFile(opened.from, opened.path);
    const size = store.exists(path) ? (new File(store.uri(path)).size ?? 0) : 0;
    if (size && size <= MAX_FILE) {
      const b64 = await store.readBase64(path);
      if (b64) noteSound = `data:audio/mp4;base64,${b64}`;
    }
  }
  const html = bookHtml({
    ...bookInput(year, all, photos),
    mode: 'player',
    sound: (d, m) => sounds.get(`${d.date}/${m.path}`),
    noteSound,
  });
  const out = cacheFile(`The ${year} book.html`);
  out.create();
  out.write(html);
  await Sharing.shareAsync(out.uri, {
    mimeType: 'text/html',
    UTI: 'public.html',
    dialogTitle: `The ${year} book with sound and video`,
  });
}

/** The yearly book as a printable PDF. Photos are embedded at a reduced size. */
export async function exportBook(year: string): Promise<void> {
  const out = await makeBookPdf(year);
  await Sharing.shareAsync(out.uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: `The ${year} book`,
  });
}

/** Makes the PDF into the cache and returns it (the simulator check saves it instead of sharing). */
export async function makeBookPdf(year: string, note?: (step: string) => void): Promise<File> {
  await flushWrites();
  note?.('flushed');
  const all = await yearOf(year);
  const photos = await bookPhotos(Object.values(all.days));
  note?.(`photos ${photos.size}`);
  const html = bookHtml(bookInput(year, all, photos));
  note?.(`html ${html.length}`);
  // A4 at 72 points per inch.
  const { uri } = await Print.printToFileAsync({
    html,
    width: 595,
    height: 842,
    margins: { top: 36, bottom: 36, left: 36, right: 36 },
  });
  note?.('printed');
  const out = cacheFile(`Journal ${year}.pdf`);
  await new File(uri).move(out);
  return out;
}

export interface RestoreReport {
  added: number;
  skipped: number;
}

/**
 * Restores from a ZIP made by this app (or any ZIP of a Journal folder). Files missing here are
 * added; files that already exist are left untouched, so nothing is ever overwritten.
 */
export async function restoreZip(uri: string): Promise<RestoreReport> {
  const zip = await JSZip.loadAsync(await new File(uri).base64(), { base64: true });
  const store = journalStore();
  let added = 0;
  let skipped = 0;
  const entries = Object.values(zip.files).filter((e) => !e.dir);
  // Accept "Journal/2026/..." as well as "2026/..." at the top level.
  const prefix = entries.every((e) => e.name.startsWith('Journal/')) ? 'Journal/' : '';
  for (const e of entries) {
    const path = e.name.slice(prefix.length);
    if (
      !path ||
      path.startsWith('__MACOSX') ||
      path.startsWith(`${READABLE}/`) ||
      path.split('/').some((p) => p.startsWith('.') || p === '..')
    )
      continue;
    if (store.exists(path)) {
      skipped++;
      continue;
    }
    if (TEXT.test(path)) await store.writeText(path, await e.async('string'));
    else await store.writeBase64(path, await e.async('base64'));
    added++;
  }
  await useJournal.getState().reload();
  return { added, skipped };
}
