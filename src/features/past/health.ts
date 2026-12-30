import { useCallback, useEffect, useMemo } from 'react';

import { addDays, addMonths, monthOf } from '@/domain/dates';
import type { HealthDay } from '@/domain/health';
import { PATTERN_WINDOW } from '@/domain/patterns';
import type { ISODate, MonthId } from '@/domain/types';
import { useToday } from '@/features/hooks';
import { needSide, useSide } from '@/state/side';

/** Health of the last 90 days, from the four or so files it is in. */
export function useRecentHealth(): (d: ISODate) => HealthDay | undefined {
  const today = useToday();
  const health = useSide((s) => s.health);
  const months = useMemo(() => {
    const out: MonthId[] = [];
    for (let m = monthOf(addDays(today, -PATTERN_WINDOW)); m <= monthOf(today); m = addMonths(m, 1)) out.push(m);
    return out;
  }, [today]);
  const missing = months.some((m) => !health[m]);
  useEffect(() => {
    if (missing) void needSide(months);
  }, [missing, months]);
  return useCallback((d: ISODate) => health[monthOf(d)]?.[d], [health]);
}
