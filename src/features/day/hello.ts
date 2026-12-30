import { create } from 'zustand';

/** Counts the times Today's circles are asked to hop once more (a month just set up shows its new goals in use). */
export const useHello = create<{ times: number }>(() => ({ times: 0 }));

/** Asked while Today is still covered; the circles wait until it can be seen. */
export function helloAgain(): void {
  useHello.setState((s) => ({ times: s.times + 1 }));
}
