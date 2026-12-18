import { parseDocument } from 'yaml';

/**
 * Every record is one JSON file (journal-v2): named fields, and for a day or a year its writing in
 * `text` (Markdown, as Day One keeps it) and its photos, videos, recordings and documents in
 * `attachments`. Files written before 1.39 were Markdown with a YAML block on top (journal-v1);
 * they are still read, and converted once on launch (storage/migrate).
 */
export const FORMAT = 'journal-v2';

export interface Parsed {
  data: Record<string, unknown>;
  body: string;
}

/** Reads a record: JSON, or a journal-v1 Markdown file (`---\nYAML\n---\nbody`). */
export function parseFrontmatter(text: string): Parsed {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (/^\s*\{/.test(src)) {
    const data = JSON.parse(src) as unknown;
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Not a journal record');
    const { text: body, ...rest } = data as Record<string, unknown>;
    return { data: rest, body: typeof body === 'string' ? body : '' };
  }
  if (!src.startsWith('---\n')) return { data: {}, body: src };
  const end = src.indexOf('\n---', 4);
  if (end < 0) return { data: {}, body: src };
  const yamlText = src.slice(4, end);
  let rest = src.slice(end + 4);
  if (rest.startsWith('\n')) rest = rest.slice(1);
  const doc = parseDocument(yamlText);
  if (doc.errors.length) throw new Error(`Invalid frontmatter: ${doc.errors[0].message}`);
  const data = doc.toJS() as unknown;
  return {
    data: data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {},
    body: rest,
  };
}

/** Writes a record as JSON, two-space indented, its writing (if any) in `text` after the fields. */
export function serializeFrontmatter(data: Record<string, unknown>, body = ''): string {
  const b = body.replace(/\s+$/, '');
  return `${JSON.stringify(b ? { ...data, text: b } : data, null, 2)}\n`;
}

// ---------- Small readers that never throw on old or hand-edited files ----------

export function str(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}

export function bool(v: unknown): boolean {
  return v === true || v === 'true' || v === 'yes';
}

export function boolOrNull(v: unknown): boolean | null {
  if (v === true || v === 'true') return true;
  if (v === false || v === 'false') return false;
  return null;
}

export function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

/** Keys of `data` not in `known`, kept so a future version's fields survive a save. */
export function extras(data: Record<string, unknown>, known: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) if (!known.includes(k)) out[k] = v;
  return out;
}
