import type { Category } from '@/domain/types';

/** Where a dragged idea would land: in this section, above the idea `before` (null: at its end). */
export interface Slot {
  category: Category;
  before: string | null;
}

/** A section on the page and the ideas in use in it, by their heights along the page's content. */
export interface Block {
  category: Category;
  top: number;
  bottom: number;
  rows: { id: string; top: number; bottom: number }[];
}

export interface Lifted {
  id: string;
  retired: boolean;
  from: Category;
  top: number;
  height: number;
}

/** The section under (or nearest to) a height, and the idea it would go above. */
export function slotAt(blocks: Block[], at: number): Slot | null {
  'worklet';
  let best: Block | null = null;
  let distance = Infinity;
  for (const b of blocks) {
    const d = at < b.top ? b.top - at : at > b.bottom ? at - b.bottom : 0;
    if (d < distance) {
      distance = d;
      best = b;
    }
  }
  if (!best) return null;
  const below = best.rows.find((r) => (r.top + r.bottom) / 2 > at);
  return { category: best.category, before: below ? below.id : null };
}

/** True when landing there would leave the list as it is. A retired idea has no place of its own within a section. */
export function isSamePlace(blocks: Block[], d: Lifted, slot: Slot): boolean {
  if (slot.category !== d.from) return false;
  if (d.retired || slot.before === d.id) return true;
  const rows = blocks.find((b) => b.category === d.from)?.rows ?? [];
  const next = rows[rows.findIndex((r) => r.id === d.id) + 1];
  return slot.before === (next?.id ?? null);
}

/** The height the lifted row settles at: where it will stand once the list has closed up behind it. */
export function landingTop(blocks: Block[], d: Lifted, slot: Slot): number {
  const b = blocks.find((x) => x.category === slot.category);
  if (!b) return d.top;
  const line = slot.before
    ? (b.rows.find((r) => r.id === slot.before)?.top ?? b.top)
    : b.rows.length
      ? b.rows[b.rows.length - 1].bottom
      : b.top;
  return line > d.top ? line - d.height : line;
}
