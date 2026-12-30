import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';

import { Room } from './backdrop';
import { FooterBar } from './layout';
import { appleSpring } from './motion';
import { Pager } from './pager';
import { T } from './text';
import { colors, GUTTER, space } from './theme';

const FILL = appleSpring(0.4);

/**
 * Pages answered one after another. The way back or out, how far along it is and the buttons stay
 * where they are; only the page between them slides, on from the right and back from the left.
 */
export function Flow({
  header,
  parts,
  label,
  index,
  render,
  footer,
}: {
  header: ReactNode;
  /** How many pages each part of the flow has; the line above the pages has a stretch for each. Null: no line. */
  parts: readonly number[] | null;
  label: string;
  index: number;
  render: (i: number) => ReactNode;
  footer: ReactNode;
}) {
  return (
    <Room style={styles.fill}>
      {header}
      {parts ? <Progress parts={parts} done={index + 1} label={label} /> : null}
      <Pager index={index} render={render} />
      <FooterBar>{footer}</FooterBar>
    </Room>
  );
}

/** Moves on with every page: a part with four pages fills in four steps. */
function Progress({ parts, done, label }: { parts: readonly number[]; done: number; label: string }) {
  const at = useSharedValue(done);
  useEffect(() => at.set(withSpring(done, FILL)), [done, at]);
  const total = parts.reduce((n, p) => n + p, 0);
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((n, p) => n + p, 0));
  return (
    <View
      style={styles.progress}
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: total, now: Math.min(done, total), text: label }}
    >
      <View style={styles.track}>
        {parts.map((size, i) => (
          <Stretch key={i} at={at} from={starts[i]} size={size} />
        ))}
      </View>
      <T variant="footnote" tone="ink2" numberOfLines={1}>
        {label}
      </T>
    </View>
  );
}

function Stretch({ at, from, size }: { at: SharedValue<number>; from: number; size: number }) {
  const fill = useAnimatedStyle(() => {
    const v = Math.max(0, Math.min(1, (at.get() - from) / size));
    return { transform: [{ translateX: `${(v - 1) * 100}%` }] };
  });
  return (
    // A part's stretch is longer the more pages it has, but a single page can still be seen.
    <View style={[styles.stretch, { flex: 1 + (size - 1) * 0.5 }]}>
      <Animated.View style={[styles.full, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  progress: { paddingHorizontal: GUTTER, gap: space.s, paddingBottom: space.s },
  track: { flexDirection: 'row', gap: 5 },
  stretch: { height: 5, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.track },
  full: { height: 5, width: '100%', borderRadius: 3, backgroundColor: colors.accent },
});
