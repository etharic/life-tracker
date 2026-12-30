import { mediaTime, type MediaRef } from '../domain/types';
import { parseFrontmatter, serializeFrontmatter } from '../format/frontmatter';
import { classify } from '../format/paths';

/**
 * A record whose file cannot be read is never written over. What is entered meanwhile waits here, beside it, and is
 * added to the good copy once there is one. The folder is hidden, so it is no part of the journal itself.
 */
export const HELD = '.held';
export const heldPath = (path: string) => `${HELD}/${path}`;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const empty = (v: unknown) => v == null || v === '' || v === false || (Array.isArray(v) && !v.length);
const nameOf = (v: unknown) =>
  isObject(v) ? String(v.id ?? v.file ?? `${v.kind}/${v.bank_id}/${v.hours}/${v.earned}`) : JSON.stringify(v);

/** `held` laid over `good`: what was entered counts, and nothing that was there goes away. */
function lay(good: unknown, held: unknown): unknown {
  if (empty(held)) return good === undefined ? held : good;
  if (Array.isArray(good) && Array.isArray(held)) {
    const out = [...good];
    for (const h of held) {
      const i = out.findIndex((g) => nameOf(g) === nameOf(h));
      if (i < 0) out.push(h);
      else if (isObject(h)) out[i] = lay(out[i], h);
    }
    return out;
  }
  if (isObject(good) && isObject(held)) {
    const out: Json = { ...good };
    for (const [k, v] of Object.entries(held)) out[k] = lay(good[k], v);
    return out;
  }
  return held;
}

/** The good copy of a record with what was entered while its file could not be read. */
export function withHeld(path: string, good: string, held: string): string {
  const g = parseFrontmatter(good);
  const h = parseFrontmatter(held);
  // Settings entered meanwhile started from the defaults, so the good copy's own values stay.
  const swap = classify(path).type === 'settings';
  const data = (swap ? lay(h.data, g.data) : lay(g.data, h.data)) as Json;
  const parts = [g.body.trim()];
  if (!swap) {
    // Two titles for one day: the restored one stays the title and the other joins the writing.
    const [a, b] = [String(g.data.title ?? '').trim(), String(h.data.title ?? '').trim()];
    if (a && b && a !== b) {
      data.title = a;
      if (!parts[0].includes(b)) parts.push(b);
    }
    const text = h.body.trim();
    if (text && !parts[0].includes(text)) parts.push(text);
  }
  if (Array.isArray(data.attachments)) {
    const time = (a: Json) =>
      mediaTime({ path: String(a.file), takenAt: a.taken_at, addedAt: a.added_at } as unknown as MediaRef);
    (data.attachments as Json[]).sort((a, b) => (time(a) < time(b) ? -1 : 1));
  }
  return serializeFrontmatter(data, parts.filter(Boolean).join('\n\n'));
}
