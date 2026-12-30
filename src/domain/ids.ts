/**
 * Permanent ids for things that used to be known only by their words: commitments, outlook items and misogis.
 * A record from before they had ids gets one worked out from its words, the same every time, so old
 * weeks and days still match each other and no old file has to be rewritten.
 */
export function idOfText(prefix: string, text: string): string {
  let h = 0x811c9dc5;
  for (const ch of text.trim()) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  return `${prefix}_${h.toString(36)}`;
}

const words = (s: string) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

/** The same thing in slightly different words, not something new: at least half of all its words are shared. */
export function reworded(a: string, b: string): boolean {
  if (a.trim().toLowerCase() === b.trim().toLowerCase()) return true;
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return false;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / Math.max(x.size, y.size) >= 0.5;
}

export interface Named {
  id: string;
  text: string;
}

/**
 * The items of a freely edited list after an edit. An item keeps its id while its words stay, wherever it
 * moves, and when it is only reworded; anything else is new.
 */
export function carryIds(before: Named[], texts: string[], newId: (text: string) => string): Named[] {
  const left = [...before];
  const take = (test: (n: Named) => boolean) => {
    const i = left.findIndex(test);
    return i < 0 ? null : left.splice(i, 1)[0];
  };
  const out = texts.map((text) => ({ text, id: take((n) => n.text === text)?.id ?? '' }));
  for (const o of out) if (!o.id) o.id = take((n) => reworded(n.text, o.text))?.id ?? '';
  const used = new Set([...before, ...out].map((n) => n.id));
  for (const o of out) {
    if (o.id) continue;
    let id = newId(o.text);
    // An id already taken by something else on this list, for instance one removed in this very edit.
    for (let n = 2; used.has(id); n++) id = `${newId(o.text)}_${n}`;
    o.id = id;
    used.add(id);
  }
  return out;
}
