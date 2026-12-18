import { isISODate } from '../domain/dates';
import type { ISODate, MonthId } from '../domain/types';

/** All paths are relative to the Journal/ folder and use forward slashes. */

export const BANK = 'bank.json';
export const ACHIEVEMENTS = 'achievements.json';
export const SETTINGS = 'settings.json';
export const CHALLENGE_FILES = {
  rejections: 'challenges/rejections.json',
  bucket: 'challenges/bucket-list.json',
  experiments: 'challenges/experiments.json',
} as const;
/** Where the Markdown files of before 1.39 are kept, untouched, after they were converted to JSON. */
export const ARCHIVE = 'Archive/markdown-before-1.39';
export const README = 'README.txt';
export const VIEWER = 'viewer.html';

export function monthFolder(month: MonthId): string {
  return `${month.slice(0, 4)}/${month}`;
}
export function dayPath(date: ISODate): string {
  return `${monthFolder(date.slice(0, 7))}/${date}.json`;
}
export function monthPath(month: MonthId): string {
  return `${monthFolder(month)}/month.json`;
}
export function yearPath(year: string): string {
  return `${year}/year.json`;
}
/**
 * A media link is relative to the folder of the file that links it: a day's month folder, or
 * the year folder for a year's defining moment (owner '2026').
 */
export function mediaFile(owner: ISODate | string, relative: string): string {
  if (/^\d{4}$/.test(owner)) return `${owner}/${relative}`;
  return `${monthFolder(owner.slice(0, 7))}/${relative}`;
}

export type JournalFile =
  | { type: 'day'; date: ISODate }
  | { type: 'month'; month: MonthId }
  | { type: 'year'; year: string }
  | { type: 'bank' }
  | { type: 'achievements' }
  | { type: 'settings' }
  | { type: 'challenges'; kind: 'rejections' | 'bucket' | 'experiments' }
  | { type: 'other' };

/** A record's path, JSON or (before 1.39) Markdown: what it holds. */
export function classify(path: string): JournalFile {
  if (!/\.(json|md)$/.test(path) || path.startsWith('Archive/')) return { type: 'other' };
  const p = path.replace(/\.md$/, '.json');
  if (p === BANK) return { type: 'bank' };
  if (p === ACHIEVEMENTS) return { type: 'achievements' };
  if (p === SETTINGS) return { type: 'settings' };
  if (p === CHALLENGE_FILES.rejections) return { type: 'challenges', kind: 'rejections' };
  if (p === CHALLENGE_FILES.bucket) return { type: 'challenges', kind: 'bucket' };
  if (p === CHALLENGE_FILES.experiments) return { type: 'challenges', kind: 'experiments' };
  let m = /^(\d{4})\/year\.json$/.exec(p);
  if (m) return { type: 'year', year: m[1] };
  m = /^(\d{4})\/(\d{4}-\d{2})\/month\.json$/.exec(p);
  if (m && m[2].startsWith(m[1])) return { type: 'month', month: m[2] };
  m = /^(\d{4})\/(\d{4}-\d{2})\/(\d{4}-\d{2}-\d{2})\.json$/.exec(p);
  if (m && m[3].startsWith(m[2]) && isISODate(m[3])) return { type: 'day', date: m[3] };
  return { type: 'other' };
}

/** The JSON path of a record written before 1.39 as Markdown. */
export function jsonPathOf(path: string): string {
  return path.replace(/\.md$/, '.json');
}
