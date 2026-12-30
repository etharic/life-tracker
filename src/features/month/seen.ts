import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Settings } from 'react-native';

import type { MonthId } from '@/domain/types';
import { useToday } from '@/features/hooks';

/** The numbers of this month as they were last seen: kept on the phone, never in the journal. */
let last: Record<string, number> | null = null;
const KEY = 'LTMonthSeen';
let waiting: ReturnType<typeof setTimeout> | undefined;

function seen(): Record<string, number> {
  if (last) return last;
  try {
    const v = JSON.parse(String(Settings.get(KEY) ?? '{}')) as unknown;
    last = v && typeof v === 'object' ? (v as Record<string, number>) : {};
  } catch {
    last = {};
  }
  return last;
}

function remember(month: MonthId, id: string, value: number): void {
  const all = seen();
  if (all[id] === value) return;
  // Only this month's numbers are worth keeping.
  last = Object.fromEntries(Object.entries({ ...all, [id]: value }).filter(([k]) => k.startsWith(month)));
  clearTimeout(waiting);
  waiting = setTimeout(() => Settings.set({ [KEY]: JSON.stringify(last) }), 500);
}

/**
 * A number of this month as the page should show it: the old one until the page is in sight, then
 * the new one, so the change is seen as it happens. Any other month simply has its number.
 */
export function useSeen(month: MonthId, what: string, value: number): number {
  const focused = useIsFocused();
  const now = useToday().startsWith(month);
  const id = `${month}:${what}`;
  const [shown, setShown] = useState(() => (now ? (seen()[id] ?? value) : value));
  useEffect(() => {
    if (!focused || !now) return;
    const t = setTimeout(() => {
      setShown(value);
      remember(month, id, value);
    }, 260);
    return () => clearTimeout(t);
  }, [focused, now, value, month, id]);
  return now ? shown : value;
}
