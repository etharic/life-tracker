import { isISODate } from '../domain/dates';
import { isFeelingScore } from '../domain/feelings';
import { idOfText } from '../domain/ids';
import {
  emptyDay,
  GOAL_CATEGORIES,
  HOBBY_CATEGORIES,
  type DayEntry,
  type ISODate,
  type MediaRef,
} from '../domain/types';
import { arr, bool, extras, FORMAT, obj, parseFrontmatter, serializeFrontmatter, str } from './frontmatter';

const KNOWN = [
  'format',
  'date',
  'time_zone',
  'title',
  'feeling',
  'goals',
  'hobbies',
  'hobby_hours',
  'priorities_done',
  'priorities_done_ids',
  'attachments',
] as const;

const MEDIA_LINK = /(!?)\[([^\]]*)\]\((media\/[^)\s]+)\)/g;
const AUDIO_EXT = /\.(m4a|mp3|aac|wav|caf|aif|aiff|ogg|opus|flac|mp4)$/i;
/** .mp4 can be either: the app writes `[video](…)` for a video, so only unlabelled links are guessed. */
const VIDEO_EXT = /\.(mov|m4v)$/i;

export function mediaKind(path: string, label = ''): MediaRef['kind'] {
  if (label.toLowerCase() === 'video' || VIDEO_EXT.test(path)) return 'video';
  return AUDIO_EXT.test(path) ? 'audio' : 'photo';
}

/**
 * A file body as writing plus attachments. Media links anywhere in the body are attachments;
 * lines that hold nothing but a media link are the app's own attachment lines, not writing.
 */
export function splitBody(body: string): { writing: string; media: MediaRef[] } {
  const media: MediaRef[] = [];
  const seen = new Set<string>();
  for (const m of body.matchAll(MEDIA_LINK)) {
    const path = m[3];
    if (seen.has(path)) continue;
    seen.add(path);
    media.push({ kind: m[1] === '!' ? 'photo' : mediaKind(path, m[2]), path });
  }
  const lines = body.split('\n').filter((l) => !/^\s*!?\[[^\]]*\]\(media\/[^)\s]+\)\s*$/.test(l));
  return { writing: lines.join('\n').trim(), media };
}

const KINDS = ['photo', 'video', 'audio', 'document'] as const;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined);
const time = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? v : undefined);

/** The `attachments` list of a JSON record; unknown or broken entries are left out. */
export function parseAttachments(v: unknown): MediaRef[] {
  const out: MediaRef[] = [];
  for (const raw of arr(v)) {
    const a = obj(raw);
    const path = str(a.file);
    if (!/^media\/[^/]+$/.test(path)) continue;
    const kind = KINDS.includes(a.kind as MediaRef['kind']) ? (a.kind as MediaRef['kind']) : mediaKind(path);
    const m: MediaRef = { kind, path };
    const takenAt = time(a.taken_at);
    const addedAt = time(a.added_at);
    if (takenAt) m.takenAt = takenAt;
    if (addedAt) m.addedAt = addedAt;
    if (str(a.time_zone)) m.zone = str(a.time_zone);
    if (str(a.taken_offset)) m.takenOffset = str(a.taken_offset);
    if (str(a.google_photos)) m.photos = str(a.google_photos);
    if (str(a.name)) m.name = str(a.name);
    for (const k of ['size', 'width', 'height', 'duration'] as const) {
      const n = num(a[k]);
      if (n != null) m[k] = n;
    }
    out.push(m);
  }
  return out;
}

/** Attachments as stored: snake_case fields, empty ones left out. */
export function serializeAttachments(media: MediaRef[]): Record<string, unknown>[] {
  return media.map((m) => {
    const a: Record<string, unknown> = { kind: m.kind, file: m.path };
    if (m.takenAt) a.taken_at = m.takenAt;
    if (m.addedAt) a.added_at = m.addedAt;
    if (m.zone) a.time_zone = m.zone;
    if (m.takenOffset) a.taken_offset = m.takenOffset;
    if (m.photos) a.google_photos = m.photos;
    if (m.name) a.name = m.name;
    for (const k of ['size', 'width', 'height', 'duration'] as const) if (m[k] != null) a[k] = m[k];
    return a;
  });
}

/**
 * Writing and attachments of a record. JSON keeps attachments in their own list; an old Markdown
 * file had them as links in its body. Links typed into the writing still count, as before.
 */
export function readBody(data: Record<string, unknown>, body: string): { writing: string; media: MediaRef[] } {
  const { writing, media } = splitBody(body);
  if (!('attachments' in data)) return { writing, media };
  const listed = parseAttachments(data.attachments);
  const have = new Set(listed.map((m) => m.path));
  return { writing, media: [...listed, ...media.filter((m) => !have.has(m.path))] };
}

export function parseDay(text: string, fallbackDate: ISODate): DayEntry {
  const { data, body } = parseFrontmatter(text);
  const date = isISODate(data.date) ? data.date : fallbackDate;
  const day = emptyDay(date);
  day.zone = str(data.time_zone);
  day.title = str(data.title).trim();
  day.feeling = isFeelingScore(data.feeling) ? data.feeling : null;
  const goals = obj(data.goals);
  for (const c of GOAL_CATEGORIES) day.goals[c] = bool(goals[c]);
  const hobbies = obj(data.hobbies);
  for (const c of HOBBY_CATEGORIES) day.hobbies[c] = bool(hobbies[c]);
  const hours = obj(data.hobby_hours);
  for (const c of HOBBY_CATEGORIES) {
    const h = Number(hours[c]);
    if (day.hobbies[c] && Number.isFinite(h) && h > 0 && h !== 1) day.hobbyHours[c] = Math.min(24, h);
  }
  // `priorities_done` keeps the words alone, as older versions read and write it; the ids stand beside it. Words
  // without one (from before 1.47) get the id worked out from them, as in the week they belong to.
  const ids = arr(data.priorities_done_ids).map((x) => obj(x));
  day.prioritiesDone = arr(data.priorities_done)
    .map((p) => str(p))
    .filter(Boolean)
    .map((text) => {
      const i = ids.findIndex((x) => str(x.text) === text);
      return { id: (i < 0 ? '' : str(ids.splice(i, 1)[0].id)) || idOfText('p', text), text };
    });

  const { writing, media } = readBody(data, body);
  day.writing = writing;
  day.media = media;
  day.extra = extras(data, KNOWN);
  return day;
}

export function serializeDay(day: DayEntry): string {
  const data: Record<string, unknown> = {
    format: FORMAT,
    date: day.date,
    ...(day.zone ? { time_zone: day.zone } : {}),
    title: day.title,
    feeling: day.feeling,
    goals: { ...day.goals },
    hobbies: { ...day.hobbies },
    ...(Object.keys(day.hobbyHours).length ? { hobby_hours: { ...day.hobbyHours } } : {}),
    priorities_done: day.prioritiesDone.map((p) => p.text),
    ...(day.prioritiesDone.length
      ? { priorities_done_ids: day.prioritiesDone.map((p) => ({ id: p.id, text: p.text })) }
      : {}),
    ...day.extra,
    attachments: serializeAttachments(day.media),
  };
  return serializeFrontmatter(data, day.writing.trim());
}
