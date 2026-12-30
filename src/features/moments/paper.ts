/**
 * Outlines of paper: a ticket with its notches, and torn edges. Pure, so they can be tested; drawn with SVG.
 */

/** A torn edge from (x, y0) down to (x, y1): small uneven teeth, always the same for the same height. */
export function tornDown(x: number, y0: number, y1: number, out: number): string {
  const n = Math.max(4, Math.round((y1 - y0) / 7));
  let s = '';
  for (let i = 1; i <= n; i++) {
    const y = y0 + ((y1 - y0) * i) / n;
    // Uneven on purpose; the last point is back on the line.
    const d = i === n ? 0 : (i % 2 ? 1 : 0.15) * (0.6 + 0.4 * Math.abs(Math.sin(i * 2.3)));
    s += ` L${(x + out * d).toFixed(1)} ${y.toFixed(1)}`;
  }
  return s;
}

/** The body of a ticket: rounded at its left, and at its right either half of two notches or a torn edge. */
export function ticketBody(w: number, h: number, notch: number, torn: boolean, r = 12): string {
  return (
    `M${r} 0 L${w - notch} 0 A${notch} ${notch} 0 0 0 ${w} ${notch}` +
    (torn ? tornDown(w, notch, h - notch, 4) : ` L${w} ${h - notch}`) +
    ` A${notch} ${notch} 0 0 0 ${w - notch} ${h} L${r} ${h} A${r} ${r} 0 0 1 0 ${h - r} L0 ${r} A${r} ${r} 0 0 1 ${r} 0 Z`
  );
}

/** Its stub: the other halves of the notches at its left, rounded at its right. */
export function ticketStub(w: number, h: number, notch: number, r = 12): string {
  return (
    `M${notch} 0 L${w - r} 0 A${r} ${r} 0 0 1 ${w} ${r} L${w} ${h - r} A${r} ${r} 0 0 1 ${w - r} ${h} L${notch} ${h}` +
    ` A${notch} ${notch} 0 0 0 0 ${h - notch} L0 ${notch} A${notch} ${notch} 0 0 0 ${notch} 0 Z`
  );
}

/** A page torn off along its top: teeth along the top, a plain sheet below. */
export function tornPage(w: number, h: number, tooth = 9): string {
  const n = Math.round(w / tooth);
  let s = 'M0 0';
  for (let i = 1; i <= n; i++) s += ` L${((w * (i - 0.5)) / n).toFixed(1)} 2.6 L${((w * i) / n).toFixed(1)} 0`;
  return `${s} L${w} ${h - 6} A6 6 0 0 1 ${w - 6} ${h} L6 ${h} A6 6 0 0 1 0 ${h - 6} Z`;
}

/** The next mark a jar fills towards, and how full it is (0 to 1). Past the last one it starts another thousand. */
export function jarOf(value: number, marks: readonly number[]): { from: number; to: number; full: number } {
  const last = marks[marks.length - 1];
  const to = marks.find((m) => value < m) ?? (Math.floor(value / last) + 1) * last;
  const i = marks.indexOf(to);
  const from = i > 0 ? marks[i - 1] : i === 0 ? 0 : to - last;
  return { from, to, full: Math.max(0, Math.min(1, value / to)) };
}

/** Angles in degrees, one turn after another: the smallest way from `last` to `now`, across the seam at 180. */
export function turnBy(last: number, now: number): number {
  'worklet';
  let d = now - last;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/** The free end of a printed strip: a plain edge above, even teeth below. */
export function stripEnd(w: number, h: number, tooth = 9): string {
  const n = Math.max(1, Math.round(w / tooth));
  let s = `M0 0 L${w} 0`;
  for (let i = n; i > 0; i--) s += ` L${((w * i) / n).toFixed(1)} 1 L${((w * (i - 0.5)) / n).toFixed(1)} ${h}`;
  return `${s} L0 1 Z`;
}
