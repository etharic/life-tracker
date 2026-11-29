import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/ui/haptics';
import { T } from '@/ui/text';
import { colors, radius } from '@/ui/theme';

/** One row of the wheel; three show at a time, the middle one chosen (as in the iPhone's Timer). */
const ROW = 30;
const STEP = 0.5;
const MAX = 24;
const VALUES = Array.from({ length: MAX / STEP + 1 }, (_, i) => i * STEP);

const label = (h: number) => (h === 0 ? '0' : Number.isInteger(h) ? `${h}` : h.toFixed(1));

/**
 * The time spent on a hobby today, as a small picker wheel like the iPhone's Timer: scroll the
 * hours up or down in half-hour steps, a light tick at each, and the time is saved where the wheel
 * comes to rest. Rows away from the middle fade and lean back, as on a real wheel. 0 unticks.
 */
export function HoursWheel({ hours, onChange }: { hours: number; onChange: (h: number) => void }) {
  const start = Math.round(Math.min(MAX, Math.max(0, hours)) / STEP);
  const y = useSharedValue(start * ROW);
  const last = useRef(start);
  const tick = (i: number) => {
    if (i === last.current) return;
    last.current = i;
    haptic.select();
  };
  const scroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      'worklet';
      y.set(e.contentOffset.y);
      const i = Math.round(e.contentOffset.y / ROW);
      scheduleOnRN(tick, i);
    },
  });
  const settle = (offset: number) => {
    const i = Math.min(VALUES.length - 1, Math.max(0, Math.round(offset / ROW)));
    if (VALUES[i] !== hours) onChange(VALUES[i]);
  };
  return (
    <View
      style={styles.wheel}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Time today"
      accessibilityValue={{ text: `${label(hours)} hours` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        onChange(Math.min(MAX, Math.max(0, hours + (e.nativeEvent.actionName === 'increment' ? STEP : -STEP))))
      }
    >
      {/* The chosen row sits in a soft band, as on the iPhone's wheels. */}
      <View pointerEvents="none" style={styles.band} />
      <Animated.ScrollView
        onScroll={scroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        snapToInterval={ROW}
        decelerationRate="fast"
        contentOffset={{ x: 0, y: start * ROW }}
        contentContainerStyle={styles.content}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.y)}
        onScrollEndDrag={(e) => {
          // A drag that ends without a fling has no momentum to wait for.
          if (!e.nativeEvent.velocity?.y) settle(e.nativeEvent.contentOffset.y);
        }}
        nestedScrollEnabled
      >
        {VALUES.map((v, i) => (
          <WheelRow key={v} index={i} y={y} text={label(v)} />
        ))}
      </Animated.ScrollView>
      <T variant="footnote" weight="600" tone="ink2" style={styles.unit} pointerEvents="none">
        h
      </T>
    </View>
  );
}

function WheelRow({ index, y, text }: { index: number; y: SharedValue<number>; text: string }) {
  const style = useAnimatedStyle(() => {
    const d = (y.get() - index * ROW) / ROW;
    return {
      opacity: interpolate(Math.abs(d), [0, 1, 1.6], [1, 0.35, 0], 'clamp'),
      transform: [
        { perspective: 300 },
        { rotateX: `${interpolate(d, [-1.6, 0, 1.6], [55, 0, -55], 'clamp')}deg` },
        { scale: interpolate(Math.abs(d), [0, 1], [1, 0.88], 'clamp') },
      ],
    };
  });
  return (
    <Animated.View style={[styles.row, style]}>
      <T variant="headline" style={styles.value}>
        {text}
      </T>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wheel: { width: 72, height: ROW * 3, justifyContent: 'center' },
  band: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: ROW,
    height: ROW,
    borderRadius: radius.s,
    backgroundColor: colors.fill,
  },
  content: { paddingVertical: ROW },
  row: { height: ROW, alignItems: 'center', justifyContent: 'center', paddingRight: 14 },
  value: { fontVariant: ['tabular-nums'] },
  unit: { position: 'absolute', right: 10, top: ROW + 6 },
});
