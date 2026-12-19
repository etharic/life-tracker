import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { isActive } from '@/domain/progress';
import { useStreaks, useToday } from '@/features/hooks';
import { useJournal } from '@/state/journal';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { appleSpring, EASE_OUT, RM } from '@/ui/motion';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';
import { useBump } from '@/ui/use-pop';

const days_ = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
const FLAME = 52;
const SHOW = { duration: 180, easing: EASE_OUT, reduceMotion: RM };
const HIDE = { duration: 140, easing: EASE_OUT, reduceMotion: RM };

/**
 * The top of Look back: the year as the page's title, and on its right the current run as a
 * flame with its number inside (after Duolingo). Held, the longest run and the days written this
 * year take the title's place, for as long as the finger stays down.
 */
export function Insights() {
  const today = useToday();
  const days = useJournal((s) => s.days);
  const { current, longest } = useStreaks();
  const year = today.slice(0, 4);
  const thisYear = useMemo(
    () => Object.values(days).filter((d) => d.date.startsWith(year) && isActive(d)).length,
    [days, year],
  );
  const [held, setHeld] = useState(false);
  const shown = useSharedValue(0);
  const press = useSharedValue(1);
  const bump = useBump(current);

  const record =
    current > 0 && current >= longest
      ? 'Your longest run yet.'
      : longest > 0
        ? `Your longest run is ${days_(longest)}.`
        : 'No run yet.';
  const written = `${days_(thisYear)} written in ${year}.`;
  const lit = current > 0;

  const reveal = () => {
    haptic.select();
    setHeld(true);
    shown.set(withTiming(1, SHOW));
  };
  const release = () => {
    press.set(withSpring(1, appleSpring(0.25)));
    if (!held) return;
    setHeld(false);
    shown.set(withTiming(0, HIDE));
  };
  const flameStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.get() }] }));
  const detailStyle = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: (1 - shown.get()) * 6 }],
  }));
  const titleStyle = useAnimatedStyle(() => ({ opacity: 1 - shown.get() }));

  return (
    <View style={styles.wrap}>
      {/* The year names the page; held, the flame's record takes its place for as long as the hold lasts. */}
      <View style={styles.titleBox}>
        <Animated.View style={titleStyle}>
          <T variant="display" accessibilityRole="header" numberOfLines={1}>
            {year}
          </T>
        </Animated.View>
        <Animated.View style={[styles.detail, detailStyle]} pointerEvents="none" importantForAccessibility="no">
          <T variant="headline" numberOfLines={1} adjustsFontSizeToFit>
            {record}
          </T>
          <T variant="subhead" tone="ink2" numberOfLines={1} adjustsFontSizeToFit>
            {written}
          </T>
        </Animated.View>
      </View>
      <Pressable
        onPressIn={() => press.set(withTiming(0.94, { duration: 100, easing: EASE_OUT, reduceMotion: RM }))}
        onLongPress={reveal}
        delayLongPress={220}
        onPressOut={release}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={lit ? `${days_(current)} in a row` : 'No run today yet'}
        accessibilityHint={`Hold to see your record. ${record} ${written}`}
      >
        <Animated.View style={[styles.flame, flameStyle, bump]}>
          <Icon name="flame.fill" size={FLAME} color={lit ? colors.flame : colors.ink3} />
          {/* The number sits in the round lower part of the flame. */}
          <View style={styles.numberBox} pointerEvents="none">
            {/* The symbol's inner flame is a cut-out: a disc of the same colour gives the number clean ground. */}
            <View style={[styles.disc, { backgroundColor: lit ? colors.flame : colors.ink3 }]} />
            <T
              variant="display"
              weight="700"
              chrome
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              style={[styles.number, { color: lit ? colors.onAccent : colors.bg }]}
            >
              {String(current)}
            </T>
          </View>
        </Animated.View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 44 },
  titleBox: { flex: 1, justifyContent: 'center' },
  flame: { width: FLAME, height: FLAME, alignItems: 'center', justifyContent: 'center' },
  numberBox: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: FLAME * 0.36,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: { position: 'absolute', width: FLAME * 0.6, height: FLAME * 0.6, borderRadius: FLAME * 0.3 },
  number: {
    maxWidth: FLAME * 0.62,
    textAlign: 'center',
    letterSpacing: 0,
    fontSize: 18,
    lineHeight: 22,
    fontVariant: ['tabular-nums'],
  },
  detail: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', gap: 2 },
});
