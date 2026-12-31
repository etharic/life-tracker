import { Settings } from 'react-native';

const KEY = 'LTMoments';
let all: Record<string, number> | null = null;

function read(): Record<string, number> {
  if (all) return all;
  try {
    const kept: unknown = Settings.get(KEY) ?? '{}';
    const v = typeof kept === 'string' ? (JSON.parse(kept) as unknown) : kept;
    all = v && typeof v === 'object' ? (v as Record<string, number>) : {};
  } catch {
    all = {};
  }
  return all;
}

/** What a rare moment last showed (a jar's hours, a safe opened). On the phone only; not part of the journal. */
export function lastSeen(id: string): number | undefined {
  return read()[id];
}

export function setSeen(id: string, value: number): void {
  if (read()[id] === value) return;
  all = { ...read(), [id]: value };
  Settings.set({ [KEY]: JSON.stringify(all) });
}
