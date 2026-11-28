import { StyleSheet, View } from 'react-native';

import type { ISODate } from '@/domain/types';
import { useDay } from '@/features/hooks';
import { useJournal } from '@/state/journal';
import { FeelingDial } from '@/ui/feeling-dial';
import { T } from '@/ui/text';
import { space } from '@/ui/theme';

/**
 * How today felt, on Today itself: the same dial the journal had (the circle above the coloured
 * scale, drag or tap, Clear), with its question over it, moved here unchanged.
 */
export function FeelingToday({ date }: { date: ISODate }) {
  const value = useDay(date).feeling;
  return (
    <View style={styles.gap}>
      <T variant="subhead" weight="600" tone="ink2" accessibilityRole="header">
        How did today feel?
      </T>
      <FeelingDial value={value} onChange={(v) => useJournal.getState().updateDay(date, (d) => void (d.feeling = v))} />
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: space.m },
});
