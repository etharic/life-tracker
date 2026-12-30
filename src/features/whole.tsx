import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ComponentType } from 'react';

import { addMonths, addWeeks, isISODate, monthOf, weekDates, weekOf } from '@/domain/dates';
import type { DayEntry, ISODate, MonthId, MonthRecord } from '@/domain/types';
import { isWhole, readYear, useJournal } from '@/state/journal';
import { logError } from '@/storage/error-log';
import { Empty, Screen } from '@/ui/layout';

/** What a page shows, by its address: its own day, week, month or year, and what those pages look back at. */
function idsOf(p: Record<string, string | string[] | undefined>): string[] {
  const { date, owner, week, month, year } = p;
  const day = typeof date === 'string' ? date : typeof owner === 'string' ? owner : '';
  if (isISODate(day)) {
    const w = weekDates(weekOf(day));
    return [w[0], day, w[6]];
  }
  if (typeof week === 'string' && /^\d{4}-W\d{2}$/.test(week)) {
    const w = weekDates(week);
    return [weekDates(addWeeks(week, -1))[0], w[0], w[6]];
  }
  if (typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)) return [addMonths(month, -1), month];
  return typeof year === 'string' && /^\d{4}$/.test(year) ? [year] : [];
}

/** True once everything the files have for these days, months (2026-03) or years (2026) is there. */
export function useNeed(ids: string[]): boolean | 'failed' {
  const missing = useJournal((s) =>
    ids.some((id) => (id.length > 4 || id <= s.through.slice(0, 4)) && !isWhole(s, id)),
  );
  const [failed, setFailed] = useState(false);
  const key = ids.join();
  useEffect(() => {
    if (!missing) return;
    let on = true;
    void (async () => {
      try {
        for (const id of key.split(',')) await useJournal.getState().need(id);
      } catch (e) {
        logError(e, 'background');
        if (on) setFailed(true);
      }
    })();
    return () => void (on = false);
  }, [missing, key]);
  return !missing || (failed ? 'failed' : false);
}

/**
 * A page about one day, week, month or year. An older one is read first (a moment, once a year of it), so the page
 * and every field on it start with what was written, never with nothing.
 */
export function whole<P extends object>(Page: ComponentType<P>): ComponentType<P> {
  function Whole(props: P) {
    const ready = useNeed(idsOf(useLocalSearchParams()));
    if (ready === true) return <Page {...props} />;
    return (
      <Screen>{ready === 'failed' ? <Empty title="This could not be read. Go back and try again." /> : null}</Screen>
    );
  }
  return Whole;
}

export interface YearPart {
  year: string;
  days: Record<ISODate, DayEntry>;
  months: Record<MonthId, MonthRecord>;
}

/**
 * The years with anything in them, newest first, one at a time: `more` reads the next. Kept only while the page is
 * open; one without anything `shows` looks for is passed over. A year that is in the store already comes from there, with every change made since.
 */
export function useYearsBack(shows: (p: YearPart) => boolean): { parts: YearPart[]; more: () => void; done: boolean } {
  const days = useJournal((s) => s.days);
  const months = useJournal((s) => s.months);
  const lines = useJournal((s) => s.lines);
  const counts = useJournal((s) => s.counts);
  const through = useJournal((s) => s.through);
  const wholeYears = useJournal((s) => s.whole);
  const [read, setRead] = useState<Record<string, YearPart>>({});
  const [upTo, setUpTo] = useState(1);
  const all = useMemo(
    () =>
      [...new Set([...Object.keys(lines), ...Object.keys(counts), ...Object.keys(months)].map((m) => m.slice(0, 4)))]
        .sort()
        .reverse(),
    [lines, counts, months],
  );
  const wanted = all.slice(0, upTo);
  const has = (y: string) => y > through.slice(0, 4) || !!wholeYears[y] || !!read[y];
  const next = wanted.find((y) => !has(y));
  useEffect(() => {
    if (!next) return;
    let on = true;
    readYear(next).then(
      (got) => on && setRead((r) => ({ ...r, [next]: { year: next, ...got } })),
      (e: unknown) => {
        logError(e, 'background');
        if (on) setRead((r) => ({ ...r, [next]: { year: next, days: {}, months: {} } }));
      },
    );
    return () => void (on = false);
  }, [next]);

  const parts = useMemo(() => {
    const out: YearPart[] = [];
    for (const y of wanted) {
      if (!has(y)) break;
      const own = read[y];
      // From the store: all of a whole year, and of any other the months read from their own files.
      const live = (m: MonthId) => m.startsWith(y) && (wholeYears[y] || m > through);
      const p: YearPart = { year: y, days: { ...own?.days }, months: { ...own?.months } };
      for (const [d, v] of Object.entries(days)) if (live(monthOf(d))) p.days[d] = v;
      for (const [m, v] of Object.entries(months)) if (live(m) && !v.brief) p.months[m] = v;
      out.push(p);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `wanted` and `has` are made from these
  }, [all, upTo, read, days, months, wholeYears, through]);

  const settled = !next;
  const more = useCallback(() => {
    if (settled) setUpTo((n) => Math.min(n + 1, Math.max(1, all.length)));
  }, [settled, all.length]);
  const done = settled && upTo >= all.length;
  // A year with nothing for this list is passed over at once.
  const last = parts[parts.length - 1];
  const nothing = settled && !done && (!last || !shows(last));
  useEffect(() => {
    if (!nothing) return;
    const t = setTimeout(more);
    return () => clearTimeout(t);
  }, [nothing, more]);
  return { parts, more, done };
}
