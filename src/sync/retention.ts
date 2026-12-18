/**
 * Which backup snapshots to keep in Drive, as Time Machine and phone backups keep them: every one
 * of the last 8 (two months of weeks), then the newest of each month for a year. Older ones go to
 * Drive's bin, where Google keeps them 30 more days. Pure, so it is tested.
 */
export interface Snapshot {
  id: string;
  /** The journal day it was made, YYYY-MM-DD. */
  date: string;
}

export const KEEP_RECENT = 8;
export const KEEP_MONTHS = 12;

export function snapshotsToRemove(list: Snapshot[], today: string): Snapshot[] {
  const newest = list.slice().sort((a, b) => (a.date > b.date ? -1 : a.date < b.date ? 1 : a.id < b.id ? -1 : 1));
  const keep = new Set(newest.slice(0, KEEP_RECENT).map((s) => s.id));
  const [y, m] = today.split('-').map(Number);
  const oldest = `${String(y - 1)}-${String(m).padStart(2, '0')}`;
  const months = new Set<string>();
  for (const s of newest) {
    const month = s.date.slice(0, 7);
    if (month <= oldest || months.has(month)) continue;
    months.add(month);
    keep.add(s.id);
  }
  return newest.filter((s) => !keep.has(s.id));
}
