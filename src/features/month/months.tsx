import { StyleSheet, View } from 'react-native';

import { monthOf } from '@/domain/dates';
import type { MonthId } from '@/domain/types';
import { useToday } from '@/features/hooks';
import { useJournal } from '@/state/journal';
import { haptic } from '@/ui/haptics';
import { Pager } from '@/ui/pager';
import { GUTTER } from '@/ui/theme';

import { MonthView } from './month-view';

const number = (m: MonthId) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1;
const numbered = (i: number): MonthId => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;

/** The months side by side: a swipe goes to the one before or after, from the first in the journal to this one. */
export function Months({ month, onMonth }: { month: MonthId; onMonth: (m: MonthId) => void }) {
  const now = monthOf(useToday());
  const first = useJournal((s) => Object.keys(s.lines).reduce((a, b) => (a < b ? a : b), now));
  // One still to come (set up early) stands by itself.
  const last = month > now ? month : now;
  return (
    <Pager
      fit
      swipe
      index={number(month)}
      min={Math.min(number(first), number(month))}
      max={number(last)}
      onIndex={(i) => {
        haptic.select();
        onMonth(numbered(i));
      }}
      render={(i) => (
        <View style={styles.page}>
          <MonthView month={numbered(i)} />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({ page: { paddingHorizontal: GUTTER } });
