import { classify } from '../format/paths';
import { parseFile } from '../storage/load';

/** Whether this is the text of a journal record that can be read. */
export function readable(path: string, text: string): boolean {
  try {
    return parseFile(path, text) !== null;
  } catch {
    return false;
  }
}

export const isRecord = (path: string) => path.endsWith('.json') && classify(path).type !== 'other';
