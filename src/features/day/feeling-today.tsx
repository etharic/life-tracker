import type { ISODate } from '@/domain/types';
import { useDay } from '@/features/hooks';
import { clearFeeling } from '@/state/deletions';
import { useJournal } from '@/state/journal';
import { FeelingDial } from '@/ui/feeling-dial';

/** How today felt, on Today: the question, then the dial (its circle above the coloured scale). */
export function FeelingToday({ date }: { date: ISODate }) {
  const value = useDay(date).feeling;
  return (
    <FeelingDial
      question="How did today feel?"
      value={value}
      onChange={(v) =>
        v == null ? clearFeeling(date) : useJournal.getState().updateDay(date, (d) => void (d.feeling = v))
      }
    />
  );
}
