/**
 * How things under a finger move, as in Apple's own apps (“Designing Fluid Interfaces”, WWDC 2018).
 * Worklets: they run where the finger is followed.
 */

/** Where something let go at this speed (per second) would come to rest by itself. */
export function landing(at: number, velocity: number, rate = 0.99): number {
  'worklet';
  return at + ((velocity / 1000) * rate) / (1 - rate);
}

/** Past an edge it still follows, less and less: UIScrollView's own curve. `over` and `size` in the same unit. */
export function rubber(over: number, size: number): number {
  'worklet';
  const a = Math.abs(over);
  return (Math.sign(over) * a * size * 0.55) / (size + 0.55 * a);
}
