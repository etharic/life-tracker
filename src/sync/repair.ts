import { classify } from '../format/paths';
import { parseFile } from '../storage/load';
import type { Store } from '../storage/store';

/** Whether this is the text of a journal record that can be read. */
export function readable(path: string, text: string): boolean {
  try {
    return parseFile(path, text) !== null;
  } catch {
    return false;
  }
}

export const isRecord = (path: string) => path.endsWith('.json') && classify(path).type !== 'other';

/**
 * Looks into records before they are synced. `damaged` ones hold no readable record. `closed` ones could not be
 * opened just now (iOS keeps files shut while the iPhone is locked): they may be perfectly good, so they are
 * neither sent nor replaced.
 */
export async function inspect(store: Store, paths: Iterable<string>) {
  const damaged = new Set<string>();
  const closed = new Set<string>();
  for (const path of paths) {
    if (!isRecord(path)) continue;
    try {
      const text = await store.readText(path);
      if (text != null && !readable(path, text)) damaged.add(path);
    } catch {
      closed.add(path);
    }
  }
  return { damaged, closed };
}
