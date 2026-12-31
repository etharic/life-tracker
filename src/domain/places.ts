import { addDays, addMonths, daysInMonth, monthOf } from './dates';
import type { ISODate, MonthId } from './types';

/**
 * Where a day was spent: coordinates and times, never a name. Clearline's small recorder writes down what iOS tells it;
 * here that becomes visits, kept in 2026/2026-12/places.json. `at` and `to` are seconds since 1970, `off` the minutes
 * that place's clock was ahead of UTC then.
 */
export interface Visit {
  /** The place it belongs to; the same id for every visit there. */
  place: string;
  lat: number;
  lon: number;
  at: number;
  /** Null while it lasts, or when the leaving was never told. */
  to: number | null;
  off: number;
  zone: string;
  /** Worked out from two moves, not told by iOS as a visit: the spot can be a few hundred metres off. */
  rough?: boolean;
}

/** A place for the map: where, and which days of which month (one bit a day). Never one entry per visit. */
export interface Place {
  id: string;
  lat: number;
  lon: number;
  days: Record<MonthId, number>;
}

/** One line of the recorder. */
export type Note =
  | { k: 'visit'; a: number | null; d: number | null; la: number; lo: number; o: number; z: string }
  | { k: 'move'; t: number; la: number; lo: number; o: number; z: string };

export function readNotes(text: string): Note[] {
  const out: Note[] = [];
  for (const line of text.split('\n')) {
    try {
      const n = JSON.parse(line) as Note;
      const time = n.k === 'move' ? n.t : n.k === 'visit' ? (n.a ?? n.d) : null;
      if (typeof time === 'number' && Math.abs(n.la) <= 90 && Math.abs(n.lo) <= 180) out.push(n);
    } catch {
      // Half a line, from being closed while writing.
    }
  }
  return out;
}

const RAD = Math.PI / 180;
/** Metres between two spots. */
export function apart(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const SAME_PLACE = 150;
/** A move is only told after some hundred metres, so its spot is no better than that. */
const ROUGH_PLACE = 600;
/** Two moves this far apart in time: the time between was spent somewhere. */
const STAY = 30 * 60;
const SAME_TIME = 10 * 60;

export function nearest(
  places: { id: string; lat: number; lon: number }[],
  at: { lat: number; lon: number },
  within: number,
) {
  let best: { id: string; lat: number; lon: number } | null = null;
  let far = within;
  for (const p of places) {
    if (Math.abs(p.lat - at.lat) > 0.02) continue;
    const d = apart(p, at);
    if (d <= far) [best, far] = [p, d];
  }
  return best;
}

/**
 * The recorder's notes taken into the visits there are. Taking the same notes twice changes nothing: a visit is known
 * by where and when it began. `last`: the last move before these notes, so a stay that ends with the first is seen.
 */
export function takeNotes(
  had: Visit[],
  known: { id: string; lat: number; lon: number }[],
  notes: Note[],
  last: Extract<Note, { k: 'move' }> | null,
): { visits: Visit[]; last: Extract<Note, { k: 'move' }> | null } {
  const visits = had.map((v) => ({ ...v }));
  const places = [...known];
  const end = (v: Visit) => v.to ?? v.at;
  const placeOf = (lat: number, lon: number, at: number, rough: boolean): string => {
    const p = nearest(places, { lat, lon }, rough ? ROUGH_PLACE : SAME_PLACE);
    if (p) return p.id;
    let id = `p${Math.round(at).toString(36)}`;
    while (places.some((x) => x.id === id)) id += 'x';
    places.push({ id, lat, lon });
    return id;
  };
  const spot = (n: Note) => ({ lat: Math.round(n.la * 1e5) / 1e5, lon: Math.round(n.lo * 1e5) / 1e5 });

  for (const n of notes) {
    if (n.k !== 'visit' || n.a == null) continue;
    const at = Math.round(n.a);
    const to = n.d == null ? null : Math.round(n.d);
    const where = spot(n);
    // iOS tells a visit twice, on arriving and on leaving, and may move its spot a little in between.
    const same = visits.find(
      (v) =>
        !v.rough &&
        apart(v, where) <= 2 * SAME_PLACE &&
        (Math.abs(v.at - at) <= SAME_TIME || (v.to != null && at >= v.at && at <= v.to + SAME_TIME)),
    );
    if (same) {
      if (to != null && to > end(same)) same.to = to;
      continue;
    }
    visits.push({ place: placeOf(where.lat, where.lon, at, false), ...where, at, to, off: n.o, zone: n.z });
  }

  const moves = [...(last ? [last] : []), ...notes.filter((n) => n.k === 'move')].sort((a, b) => a.t - b.t);
  for (let i = 0; i + 1 < moves.length; i++) {
    const [a, b] = [moves[i], moves[i + 1]];
    if (b.t - a.t < STAY) continue;
    const at = Math.round(a.t);
    if (visits.some((v) => v.rough && v.at === at)) continue;
    const where = spot(a);
    visits.push({
      place: placeOf(where.lat, where.lon, at, true),
      ...where,
      at,
      to: Math.round(b.t),
      off: a.o,
      zone: a.z,
      rough: true,
    });
  }
  // What iOS told as a visit is better than what was worked out for the same time.
  const told = visits.filter((v) => !v.rough);
  const kept = visits.filter(
    (v) =>
      !v.rough ||
      !told.some(
        (t) =>
          t.at < end(v) - 60 && (t.to ?? Number.POSITIVE_INFINITY) > v.at + 60 && (t.to != null || t.at <= v.at + STAY),
      ),
  );
  kept.sort((a, b) => a.at - b.at);
  return { visits: kept, last: moves[moves.length - 1] ?? last };
}

const wall = (sec: number, off: number) => new Date((sec + off * 60) * 1000).toISOString();
/** "14:05", by the clock of that place. */
export const clockOf = (v: Visit, which: 'at' | 'to') => (v[which] == null ? '' : wall(v[which], v.off).slice(11, 16));
/** The journal's own day, which starts at the hour set in Plan. */
export const dayOf = (sec: number, off: number, dayStart: number): ISODate =>
  wall(sec - dayStart * 3600, off).slice(0, 10);

export function daysOf(v: Visit, dayStart: number): ISODate[] {
  const first = dayOf(v.at, v.off, dayStart);
  // Left at the very start of a day is not a day spent there.
  const last = v.to == null ? first : dayOf(Math.max(v.at, v.to - 60), v.off, dayStart);
  const out: ISODate[] = [];
  for (let d = first; d <= last && out.length < 62; d = addDays(d, 1)) out.push(d);
  return out;
}

/** The places with one month put in from its visits (and those of the month before, for a stay across the first). */
export function withMonth(places: Place[], month: MonthId, visits: Visit[], dayStart: number): Place[] {
  const bits = new Map<string, number>();
  const spots = new Map<string, Visit>();
  for (const v of visits) {
    if (!spots.has(v.place)) spots.set(v.place, v);
    for (const d of daysOf(v, dayStart))
      if (monthOf(d) === month) bits.set(v.place, (bits.get(v.place) ?? 0) | (1 << (Number(d.slice(8)) - 1)));
  }
  const out: Place[] = [];
  for (const p of places) {
    const { [month]: was, ...rest } = p.days;
    const now = bits.get(p.id);
    bits.delete(p.id);
    if (was === now) out.push(p);
    else if (now || Object.keys(rest).length) out.push({ ...p, days: now ? { ...rest, [month]: now } : rest });
  }
  for (const [id, b] of bits) {
    const v = spots.get(id)!;
    out.push({ id, lat: v.lat, lon: v.lon, days: { [month]: b } });
  }
  return out;
}

/** The visits of one month's file put into the places as they are: how the whole list is made again, month by month. */
export function addVisits(places: Place[], month: MonthId, visits: Visit[], dayStart: number): void {
  const byId = new Map(places.map((p) => [p.id, p]));
  const next = addMonths(month, 1);
  for (const v of visits) {
    let p = byId.get(v.place);
    for (const d of daysOf(v, dayStart)) {
      const m = monthOf(d);
      if (m !== month && m !== next) continue;
      if (!p) {
        p = { id: v.place, lat: v.lat, lon: v.lon, days: {} };
        byId.set(p.id, p);
        places.push(p);
      }
      p.days[m] = (p.days[m] ?? 0) | (1 << (Number(d.slice(8)) - 1));
    }
  }
}

/** Every day spent at a place, newest first. */
export function daysAt(p: Place): ISODate[] {
  const out: ISODate[] = [];
  for (const m of Object.keys(p.days).sort().reverse())
    for (let d = daysInMonth(m); d > 0; d--)
      if (p.days[m] & (1 << (d - 1))) out.push(`${m}-${String(d).padStart(2, '0')}`);
  return out;
}
export function countDays(p: Place): number {
  let n = 0;
  for (let b of Object.values(p.days)) for (; b; b &= b - 1) n++;
  return n;
}
export const before = (m: MonthId) => addMonths(m, -1);

// ---------- The file ----------

function stamp(sec: number, off: number): string {
  const sign = off < 0 ? '-' : '+';
  const a = Math.abs(off);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${wall(sec, off).slice(0, 19)}${sign}${two(Math.floor(a / 60))}:${two(a % 60)}`;
}

export function serializeVisits(month: MonthId, visits: Visit[]): string {
  const list = visits.map((v) => ({
    place_id: v.place,
    latitude: v.lat,
    longitude: v.lon,
    arrived: stamp(v.at, v.off),
    left: v.to == null ? null : stamp(v.to, v.off),
    time_zone: v.zone,
    ...(v.rough ? { approximate: true } : {}),
  }));
  return `${JSON.stringify({ format: 'journal-v2', type: 'places', month, visits: list }, null, 2)}\n`;
}

export function parseVisits(text: string): Visit[] {
  const raw = JSON.parse(text) as { type?: string; visits?: Record<string, unknown>[] };
  if (raw?.type !== 'places' || !Array.isArray(raw.visits)) throw new Error('Not a places file');
  return raw.visits.map((v) => {
    const at = String(v.arrived);
    const m = /([+-])(\d{2}):(\d{2})$/.exec(at);
    const off = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
    return {
      place: String(v.place_id),
      lat: Number(v.latitude),
      lon: Number(v.longitude),
      at: Date.parse(at) / 1000,
      to: v.left ? Date.parse(String(v.left)) / 1000 : null,
      off,
      zone: String(v.time_zone ?? ''),
      ...(v.approximate ? { rough: true } : {}),
    };
  });
}
