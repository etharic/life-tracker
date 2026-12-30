import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import JSZip from 'jszip';
import { Settings } from 'react-native';

import { monthName } from '../domain/dates';
import { clockOf, daysOf } from '../domain/places';
import type { MonthId } from '../domain/types';
import { README, VIEWER } from '../format/paths';
import { READABLE, readableMonth } from '../format/readable';
import { readmeText } from '../format/readme';
import { flushWrites, journalStore, readYear, settleNow, useJournal } from '../state/journal';
import type { JournalData } from '../storage/load';
import { isLargeMedia } from '../sync/units';
import { bookNote } from '../domain/book-rules';
import { misogiFor } from '../domain/misogi';
import { needSide, useSide } from '../state/side';
import { smallUri } from '../state/media';
import { bookParts, type BookInput, type Edition, type Thumb } from './book';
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

/**
 * Records a backup the owner confirmed as saved somewhere off the phone. The share sheet closes the
 * same way whether a copy was saved, cancelled or kept on the phone, so it never counts by itself.
 */
export function confirmBackup() {
  const today = useJournal.getState().today;
  useJournal.getState().updateSettings((s) => {
    s.lastBackup = today;
  });
}

/**
 * One ZIP of the journal: every record, thumbnail and document, viewer.html and README.txt, and a readable Markdown
 * copy of every month in Readable/. The photos, videos and recordings themselves are in Google Photos.
 */
export async function exportZip(onProgress?: (pct: number) => void): Promise<void> {
  const out = await buildZip(onProgress);
  await Sharing.shareAsync(out.uri, {
    mimeType: 'application/zip',
    UTI: 'public.zip-archive',
    dialogTitle: 'Save the journal',
  });
}

/** Builds the ZIP in the cache folder. */
async function buildZip(onProgress?: (pct: number) => void): Promise<File> {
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
    if (isLargeMedia(f.path)) continue;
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
  const out = cacheFile(`Journal-${useJournal.getState().today}.zip`);
  out.create();
  await out.write(b64, { encoding: 'base64' });
  return out;
}

/** Whose journal it is, for "…’s 2026". Clearline says so in the finished app; empty anywhere else. */
export function bookTitle(year: string): string {
  const owner: unknown = Settings.get('LTOwner');
  return typeof owner === 'string' && owner.trim() ? `${owner.trim()}’s ${year}` : year;
}

const small: Thumb = (owner, m) => {
  const uri = smallUri(owner, m);
  if (!uri) return undefined;
  try {
    return `data:image/jpeg;base64,${new File(uri).base64Sync()}`;
  } catch {
    // A picture that cannot be read is named instead; the file itself is untouched.
    return undefined;
  }
};

async function bookInput(year: string): Promise<BookInput> {
  await flushWrites();
  const next = `${Number(year) + 1}-01`;
  const [own, after] = [await yearOf(year), await yearOf(next.slice(0, 4))];
  await needSide(Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`));
  const s = useJournal.getState();
  const { health, visits } = useSide.getState();
  const dayStart = s.settings.dayStartHour;
  const there = new Map<string, { lat: number; lon: number; at: string }[]>();
  for (const [m, list] of Object.entries(visits))
    if (m.startsWith(year))
      for (const v of list)
        for (const d of daysOf(v, dayStart))
          there.set(d, [...(there.get(d) ?? []), { lat: v.lat, lon: v.lon, at: clockOf(v, 'at') }]);
  return {
    year,
    title: bookTitle(year),
    today: s.today,
    days: own.days,
    months: { ...own.months, ...(after.months[next] ? { [next]: after.months[next] } : {}) },
    yearRec: s.years[year],
    note: s.settings.noteToReaders,
    misogi: misogiFor(s.years, year),
    openedNote: bookNote(s.years, year, s.today),
    achievements: s.achievements,
    finished: Object.values(s.challenges).flat(),
    health: Object.assign({}, ...Object.entries(health).flatMap(([m, h]) => (m.startsWith(year) ? [h] : []))),
    placesOf: (d) => there.get(d) ?? [],
  };
}

/**
 * Makes the yearbook into the cache: a PDF to print, or one page for any browser with the small pictures in it.
 * `tell` hears each month as it is added.
 */
export async function makeBook(
  year: string,
  edition: Edition,
  tell?: (month: MonthId | null, doing: string) => void,
): Promise<File> {
  const input = await bookInput(year);
  const html: string[] = [];
  const page = edition === 'digital' ? cacheFile(`${input.title}.html`) : null;
  page?.create();
  for (const part of bookParts(input, edition, small)) {
    // A year of small pictures is never held at once: each month goes to the file as it is made.
    if (page) await page.write(part.html, { append: true });
    else html.push(part.html);
    if (part.month) tell?.(part.month, `Adding ${monthName(part.month)}`);
    await new Promise((r) => setTimeout(r, 0));
  }
  if (page) return page;
  tell?.(null, 'Laying out the pages');
  // A4 at 72 points per inch.
  const { uri } = await Print.printToFileAsync({
    html: html.join('\n'),
    width: 595,
    height: 842,
    margins: { top: 36, bottom: 36, left: 36, right: 36 },
  });
  const out = cacheFile(`${input.title}.pdf`);
  await new File(uri).move(out);
  return out;
}

export async function shareBook(book: File, edition: Edition): Promise<void> {
  await Sharing.shareAsync(
    book.uri,
    edition === 'print'
      ? { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' }
      : { mimeType: 'text/html', UTI: 'public.html' },
  );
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
