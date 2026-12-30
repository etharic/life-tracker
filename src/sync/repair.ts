import { classify } from '../format/paths';
import { parseFile } from '../storage/load';
import { sideReadable } from '../storage/side';

/** Whether this is the text of a journal record that can be read. */
export function readable(path: string, text: string): boolean {
  const side = sideReadable(path, text);
  if (side !== null) return side;
  try {
    return parseFile(path, text) !== null;
  } catch {
    return false;
  }
}

export const isRecord = (path: string) =>
  path.endsWith('.json') && (classify(path).type !== 'other' || sideReadable(path, '') !== null);
