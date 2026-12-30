import { create } from 'zustand';

/** How long a deletion can be taken back. */
export const UNDO_MS = 6000;

export interface Offer {
  id: number;
  /** What happened, in a few words: “Read more” deleted. */
  text: string;
  undo: () => void;
}

interface UndoState {
  offer: Offer | null;
}

export const useUndo = create<UndoState>(() => ({ offer: null }));

let count = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let finish: (() => void) | undefined;

/** The change stands: what was waiting for it (removing a file) happens now. */
function settle(): void {
  clearTimeout(timer);
  const last = finish;
  finish = undefined;
  last?.();
}

/**
 * Offers to take back what was just deleted or cleared, for a few seconds. One at a time: a newer
 * one settles the one before. `done` runs once it can no longer be taken back.
 */
export function offerUndo(text: string, undo: () => void, done?: () => void): void {
  settle();
  finish = done;
  useUndo.setState({ offer: { id: ++count, text, undo } });
  timer = setTimeout(endOffer, UNDO_MS);
}

export function endOffer(): void {
  settle();
  useUndo.setState({ offer: null });
}

export function takeBack(): void {
  const { offer } = useUndo.getState();
  clearTimeout(timer);
  finish = undefined;
  useUndo.setState({ offer: null });
  offer?.undo();
}
