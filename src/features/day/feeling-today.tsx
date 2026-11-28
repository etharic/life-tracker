import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { feeling, FEELINGS } from '@/domain/feelings';
import type { ISODate } from '@/domain/types';
import { useDay } from '@/features/hooks';
import { useJournal } from '@/state/journal';
import { haptic } from '@/ui/haptics';
import { Ribbon } from '@/ui/ribbon';
import { T } from '@/ui/text';
import { colors, radius, space } from '@/ui/theme';
import { usePop } from '@/ui/use-pop';

/**
 * How today felt, on Today itself (moved out of the journal): a ribbon with the feeling's name
 * and the eleven-step scale. A tap on a step sets it at once; a tap on the chosen step clears it.
 * The chosen step stands taller, in its own colour; the others stay quiet until one is chosen.
 */
export function FeelingToday({ date }: { date: ISODate }) {
  const value = useDay(date).feeling;
  const f = feeling(value);
  const set = (v: number | null) => {
    if (v == null) haptic.commit();
    else haptic.select();
    useJournal.getState().updateDay(date, (d) => void (d.feeling = v));
  };
  return (
    <Ribbon label="Feeling" tint={colors.ink2} soft={colors.fill}>
      <View
        style={styles.wrap}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="How did today feel?"
        accessibilityValue={{ text: f ? `${f.score} of 10, ${f.name}` : 'Not chosen yet' }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const cur = value ?? 5;
          if (e.nativeEvent.actionName === 'increment') set(Math.min(10, value == null ? 5 : cur + 1));
          if (e.nativeEvent.actionName === 'decrement') set(Math.max(0, value == null ? 5 : cur - 1));
        }}
      >
        <View style={styles.head}>
          {f ? (
            <>
              <T variant="headline">{f.name}</T>
              <T variant="subhead" tone="ink2" style={styles.tabular}>
                {`${f.score} of 10`}
              </T>
            </>
          ) : (
            <T variant="headline" tone="ink2">
              How did today feel?
            </T>
          )}
        </View>
        <View style={styles.scale}>
          {FEELINGS.map((x) => (
            <Step
              key={x.score}
              color={x.color}
              chosen={value === x.score}
              faded={value != null && value !== x.score}
              onPress={() => set(value === x.score ? null : x.score)}
            />
          ))}
        </View>
      </View>
    </Ribbon>
  );
}

function Step({
  color,
  chosen,
  faded,
  onPress,
}: {
  color: string;
  chosen: boolean;
  faded: boolean;
  onPress: () => void;
}) {
  const pop = usePop(chosen, 0.18);
  return (
    <Pressable onPress={onPress} hitSlop={{ top: 12, bottom: 12 }} style={styles.stepHit}>
      <Animated.View
        style={[styles.step, { backgroundColor: color, opacity: faded ? 0.35 : 1 }, chosen && styles.stepChosen, pop]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.m, paddingHorizontal: space.s, paddingVertical: space.s },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  tabular: { fontVariant: ['tabular-nums'] },
  scale: { flexDirection: 'row', gap: 3, alignItems: 'center', height: 40 },
  stepHit: { flex: 1, height: 40, justifyContent: 'center' },
  step: {
    height: 22,
    borderRadius: radius.s,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.edge,
  },
  stepChosen: { height: 36, borderWidth: 2, borderColor: colors.ink },
});
