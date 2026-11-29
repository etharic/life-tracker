import type { ISODate } from '@/domain/types';
import { useDay } from '@/features/hooks';
import { useJournal } from '@/state/journal';
import { FeelingDial } from '@/ui/feeling-dial';

import { TodayCard } from './today-card';

/**
 * How today felt, on Today: the dial (its circle above the coloured scale, drag or tap) in one
 * card, the question as the card's title.
 */
export function FeelingToday({ date }: { date: ISODate }) {
  const value = useDay(date).feeling;
  return (
    <TodayCard>
      <FeelingDial
        title="How did today feel?"
        value={value}
        onChange={(v) => useJournal.getState().updateDay(date, (d) => void (d.feeling = v))}
      />
    </TodayCard>
  );
}
