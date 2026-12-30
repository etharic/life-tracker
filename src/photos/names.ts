import type { MediaRef } from '../domain/types';
import { mediaFile } from '../format/paths';

/** Every file of the journal in Google Photos begins with this: its name is how it is found there. */
export const PREFIX = 'LifeTracker_';

const base = (path: string) => path.replace(/^media\//, '');
/** Its name without the ending. No two files of a folder share one, so a search finds a single file. */
export const stemOf = (path: string) => base(path).replace(/\.[^.]+$/, '');

/** The name a file goes to Google Photos under. Google Photos holds no sound alone: a recording goes as a video. */
export function googleName(ref: Pick<MediaRef, 'kind' | 'path'>, again = 0): string {
  const stem = stemOf(ref.path);
  const ext = ref.kind === 'audio' ? 'mp4' : (/\.([^.]+)$/.exec(ref.path)?.[1] ?? 'jpg');
  return `${stem.startsWith(PREFIX) ? '' : PREFIX}${stem}${again ? `-${again + 1}` : ''}.${ext}`;
}

/** The small picture that always stays on the phone, from the Journal/ folder. */
export const thumbFile = (owner: string, ref: Pick<MediaRef, 'path'>) =>
  mediaFile(owner, `thumbs/${base(ref.path)}.jpg`);
/** Recordings and documents have none. */
export const hasThumb = (ref: Pick<MediaRef, 'kind'>) => ref.kind === 'photo' || ref.kind === 'video';
/** Google Photos keeps the original of these. */
export const isLarge = (ref: Pick<MediaRef, 'kind'>) => ref.kind !== 'document';

/** Opens Google Photos with this file at the top of what it finds. */
export const googleLink = (name: string) => `https://photos.google.com/search/${encodeURIComponent(name)}`;
