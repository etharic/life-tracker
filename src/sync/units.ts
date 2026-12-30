import type { MonthId } from '../domain/types';
import { VIEWER } from '../format/paths';

/**
 * What is sent to Drive as one file. A finished month is one package ("2026-10"); everything else is a file by
 * itself, under its own path. This month and the last are still single files: the ones that change.
 */
export type Unit = string;
export const isPackage = (u: Unit) => /^\d{4}-\d{2}$/.test(u);

const MEDIA = /\.(jpe?g|png|heic|heif|gif|webp|dng|mov|mp4|m4v|m4a|mp3|aac|wav|caf|aiff?|ogg|opus|flac)$/i;
/** The voice note sealed at a year's review. It is in no other place than here and in the copy. */
export const isSealedFile = (path: string) => /^\d{4}\/media\/sealed-\d{4}\./.test(path);
/** Photos, videos and recordings: their home is Google Photos, so Drive gets only their thumbnails. */
export const isLargeMedia = (path: string) => /\/media\//.test(path) && MEDIA.test(path) && !isSealedFile(path);
export const isDocument = (path: string) =>
  /^\d{4}\/(\d{4}-\d{2}\/)?media\//.test(path) && !MEDIA.test(path) && !isSealedFile(path);

/** The month folder a file is in. */
export const monthIn = (path: string): MonthId | null => /^\d{4}\/(\d{4}-\d{2})\//.exec(path)?.[1] ?? null;

/** The unit a file is sent in, or null when it is not copied. `through`: the last finished month. */
export function unitOf(path: string, through: MonthId): Unit | null {
  if (path.split('/').some((p) => p.startsWith('.')) || path === VIEWER || isLargeMedia(path)) return null;
  const m = monthIn(path);
  return m && m <= through && !isDocument(path) ? m : path;
}

/** Whether the copy it replaces is kept for a year. This month's files have Drive's own versions, documents never change. */
export const isKept = (u: Unit) => isPackage(u) || !(monthIn(u) || /\/(media|thumbs)\//.test(u));
