import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { monthDates, monthName } from '@/domain/dates';
import { feeling } from '@/domain/feelings';
import { count, lineLookup } from '@/domain/lines';
import { ringStat } from '@/domain/progress';
import { formatHours, type MonthId } from '@/domain/types';
import { useToday } from '@/features/hooks';
import { stripEnd } from '@/features/moments/paper';
import { useJournal } from '@/state/journal';
import { haptic } from '@/ui/haptics';
import { RM } from '@/ui/motion';
import { T } from '@/ui/text';
import { colors, GUTTER, space, usePalette } from '@/ui/theme';

/** A printer feeds at one speed, line by line. A whole year never takes longer than the last number. */
const MONTH_MS = 620;
const LONGEST_MS = 3200;
/** One printed line: the paper moves by whole ones. */
const LINE = 3;
const END = 7;

/**
 * A year as a strip of paper that comes out of a slot, a month at a time: January first, so it hangs lowest, and
 * the newest month is just under the slot. `out` is how many of the months are out of it; when it grows, the
 * paper moves on from wherever it is.
 */
export function Strip({ months, from, out }: { months: MonthId[]; from: number; out: number }) {
  const p = usePalette();
  const printed = useSharedValue(from);
  const tall = useSharedValue<Record<string, number>>({});
  const [width, setWidth] = useState(0);
  const [measured, setMeasured] = useState(0);
  const ready = measured >= months.length;

  useEffect(() => {
    if (!ready || printed.get() === out) return;
    const far = Math.abs(out - printed.get());
    printed.set(
      withTiming(out, { duration: Math.min(LONGEST_MS, far * MONTH_MS), easing: Easing.linear, reduceMotion: RM }),
    );
  }, [out, ready, printed]);
  useAnimatedReaction(
    () => Math.floor(printed.get() + 0.001),
    (now, before) => {
      if (before !== null && now > before) scheduleOnRN(haptic.select);
    },
  );

  const feed = useAnimatedStyle(() => {
    const all = tall.get();
    const at = printed.get();
    // What is still inside: the months above the last one that is out, and what is left of the one coming.
    let inside = 0;
    for (let i = 0; i < months.length; i++) inside += (all[months[i]] ?? 0) * Math.max(0, Math.min(1, i + 1 - at));
    return {
      transform: [{ translateY: -(Math.round(inside / LINE) * LINE) - (at <= 0 ? END + 2 : 0) }],
      opacity: Object.keys(all).length < months.length ? 0 : 1,
    };
  });
  // Kept here too: the months report all at once, and a shared value read back right after is still the one before.
  const heights = useRef<Record<string, number>>({});
  const measure = (m: MonthId, h: number) => {
    const next = { ...heights.current, [m]: h };
    heights.current = next;
    tall.set(next);
    setMeasured(Object.keys(next).length);
  };

  return (
    <View>
      <View style={styles.room}>
        <Animated.View style={feed} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {[...months].reverse().map((m) => (
            <View
              key={m}
              style={{ backgroundColor: p.surface }}
              onLayout={(e) => measure(m, e.nativeEvent.layout.height)}
            >
              <Month month={m} />
            </View>
          ))}
          {width ? (
            <Svg width={width} height={END}>
              <Path d={stripEnd(width, END)} fill={p.surface} />
            </Svg>
          ) : null}
        </Animated.View>
      </View>
      <View style={[styles.slot, { backgroundColor: p.track }]} />
      <Shade at={printed} />
    </View>
  );
}

/** The slot's lip darkens the paper just under it, only while there is paper. */
function Shade({ at }: { at: SharedValue<number> }) {
  const style = useAnimatedStyle(() => ({ opacity: at.get() > 0 ? 1 : 0 }));
  return <Animated.View pointerEvents="none" style={[styles.shade, style]} />;
}

function Month({ month }: { month: MonthId }) {
  const today = useToday();
  const line = useJournal((s) => s.lines[month]);
  const setup = useJournal((s) => s.months[month]?.setup);
  if (!line) return null;
  const day = lineLookup({ [month]: line });
  const goal = setup ? ringStat(month, setup.priority, today, day) : null;
  const skill = setup ? ringStat(month, setup.skill, today, day) : null;
  const felt = monthDates(month).map((d) => feeling(day(d)?.feeling));
  const rated = felt.filter((f) => f !== null);
  const days = count(line.a);
  return (
    <View style={styles.month}>
      <View style={styles.line}>
        <T variant="headline" style={styles.flex}>
          {monthName(month)}
        </T>
        <T variant="footnote" tone="ink2">
          {days === 1 ? '1 day' : `${days} days`}
        </T>
      </View>
      <View style={styles.bars} accessible={false}>
        {felt.map((f, i) => (
          <View key={i} style={[styles.bar, { backgroundColor: f?.color ?? colors.track }]} />
        ))}
      </View>
      {rated.length ? (
        <Entry name="How the days felt" value={(rated.reduce((k, f) => k + f.score, 0) / rated.length).toFixed(1)} />
      ) : null}
      {goal && setup ? <Entry name={setup.goals[setup.priority].text} value={`${goal.percent}%`} /> : null}
      {skill && setup ? <Entry name={setup.hobbies[setup.skill].text} value={formatHours(skill.hours ?? 0)} /> : null}
    </View>
  );
}

function Entry({ name, value }: { name: string; value: string }) {
  if (!name) return null;
  return (
    <View style={styles.line} accessible accessibilityLabel={`${name}, ${value}`}>
      <T variant="subhead" tone="ink2" numberOfLines={1} style={styles.flex}>
        {name}
      </T>
      <T variant="subhead" weight="600" style={styles.number}>
        {value}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // Clips what is still inside the printer; the paper is narrower than the slot.
  room: { overflow: 'hidden', marginTop: 5, paddingHorizontal: GUTTER },
  slot: { position: 'absolute', top: 0, left: 0, right: 0, height: 10, borderRadius: 5 },
  shade: {
    position: 'absolute',
    top: 10,
    left: GUTTER,
    right: GUTTER,
    height: 5,
    backgroundColor: 'rgba(42,30,22,0.07)',
  },
  month: {
    paddingHorizontal: space.l,
    paddingVertical: space.l,
    gap: space.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.boxBorder,
    borderStyle: 'dashed',
  },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: space.m },
  bars: { flexDirection: 'row', gap: 2, height: 10, marginVertical: space.xs },
  bar: { flex: 1, borderRadius: 2 },
  number: { fontVariant: ['tabular-nums'] },
});
