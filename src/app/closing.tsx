import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { isISODate, monthOf } from '@/domain/dates';
import { feeling } from '@/domain/feelings';
import type { Category } from '@/domain/types';
import { CATEGORY_ICON } from '@/features/day/today-board';
import { orderedGoals, orderedHobbies, useDay, useMonth, useStreaks, useToday } from '@/features/hooks';
import { Flame } from '@/ui/flame';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { appleSpring } from '@/ui/motion';
import { RollingText } from '@/ui/rolling-text';
import { T } from '@/ui/text';
import { colors, MIDDLE, SERIF, space } from '@/ui/theme';

/** The ink is across the page in under half a second. */
const SPREAD = 440;
/** One part after another, a moment apart. */
const BEAT = 320;
const RISE = appleSpring(0.5);

/** A part arriving: it rises a little and fades in, when its turn has come. */
function Part({ turn, still, children }: { turn: number; still: boolean; children: React.ReactNode }) {
  const v = useSharedValue(0);
  useEffect(() => v.set(withDelay(260 + turn * BEAT, withSpring(1, RISE))), [turn, v]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, v.get()),
    transform: [{ translateY: still ? 0 : (1 - v.get()) * 14 }],
  }));
  return <Animated.View style={[styles.part, style]}>{children}</Animated.View>;
}

/**
 * The end of a day's entry, once a day: the day's own title in a glow of how it felt, what was done
 * of its goals and hobbies, and the run it makes. The app adds no words of its own. The colour
 * runs over the paper from the Save button, once, like ink. A tap anywhere closes it at any time.
 * After a hard day (0 to 3) only the title is there.
 */
export default function Closing() {
  const params = useLocalSearchParams<{ date?: string; y?: string }>();
  const today = useToday();
  const date = isISODate(params.date) ? params.date : today;
  const day = useDay(date);
  const setup = useMonth(monthOf(date)).setup;
  const { current } = useStreaks();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const f = feeling(day.feeling);
  const hard = f != null && f.score <= 3;

  const did: { c: Category; text: string; goal: boolean }[] =
    setup && !hard
      ? [
          ...orderedGoals(setup).flatMap((c) => (day.goals[c] ? [{ c, text: setup.goals[c].text, goal: true }] : [])),
          ...orderedHobbies(setup).flatMap((c) =>
            day.hobbies[c] ? [{ c, text: setup.hobbies[c].text, goal: false }] : [],
          ),
        ]
      : [];
  const run = hard ? 0 : current;
  const turnOfRun = (day.title ? 1 : 0) + (did.length ? 1 : 0);

  // The ink: a drop at the button that covers the page, its edge a little darker as it goes.
  const from = { x: width / 2, y: Math.min(height, Number(params.y) || height - insets.bottom - 40) };
  const r = Math.hypot(width / 2, Math.max(from.y, height - from.y)) + 20;
  const ink = useSharedValue(0);
  useEffect(() => {
    ink.set(withTiming(1, { duration: SPREAD, easing: Easing.bezier(0.3, 0.1, 0.3, 1) }));
  }, [ink]);
  const spread = useAnimatedStyle(() => {
    const v = ink.get();
    return reduced ? { opacity: v } : { opacity: 1, transform: [{ scale: Math.max(0.001, v) }] };
  });
  const edge = useAnimatedStyle(() => ({ opacity: reduced ? 0 : 1 - ink.get() }));

  // The run counts up from yesterday's number when its turn comes.
  const [shown, setShown] = useState(Math.max(0, run - 1));
  useEffect(() => {
    if (!run) return;
    const t = setTimeout(
      () => {
        setShown(run);
        haptic.select();
      },
      260 + turnOfRun * BEAT + 260,
    );
    return () => clearTimeout(t);
  }, [run, turnOfRun]);

  const close = () => router.back();
  const label = [day.title, ...did.map((d) => d.text), run ? `${run} ${run === 1 ? 'day' : 'days'} in a row` : '']
    .filter(Boolean)
    .join('. ');
  const drop = { width: 2 * r, height: 2 * r, borderRadius: r, left: from.x - r, top: from.y - r };

  return (
    <Pressable
      style={styles.fill}
      onPress={close}
      onAccessibilityEscape={close}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Closes the day"
    >
      {f ? (
        <Animated.View pointerEvents="none" style={[styles.drop, drop, spread]}>
          <View style={[styles.wash, { backgroundColor: f.color }]} />
          <Animated.View style={[styles.edge, { borderRadius: r, borderColor: f.color }, edge]} />
        </Animated.View>
      ) : null}
      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xxl },
        ]}
        showsVerticalScrollIndicator={false}
        // The whole page is one button; it only scrolls when large text needs the room.
        bounces={false}
      >
        <Pressable onPress={close} style={styles.stack} accessible={false}>
          {day.title ? (
            <Part turn={0} still={reduced}>
              {f ? <Glow color={f.color} /> : null}
              <T variant="journalTitle" center style={styles.title}>
                {day.title}
              </T>
            </Part>
          ) : null}
          {did.length ? (
            <Part turn={day.title ? 1 : 0} still={reduced}>
              <View style={styles.did}>
                {did.map((d) => (
                  <View key={d.c} style={styles.line}>
                    <View style={[styles.face, { backgroundColor: d.goal ? colors.accent : colors.hobby }]}>
                      <Icon name={CATEGORY_ICON[d.c]} size={13} color={colors.onAccent} weight="semibold" />
                    </View>
                    <T variant="body" style={styles.shrink}>
                      {d.text}
                    </T>
                  </View>
                ))}
              </View>
            </Part>
          ) : null}
          {run ? (
            <Part turn={turnOfRun} still={reduced}>
              <View style={styles.run}>
                <Flame size={34} />
                <RollingText variant="pageTitle" style={styles.number} text={String(shown)} />
              </View>
              <T variant="subhead" tone="ink2" center>
                {run === 1 ? 'day in a row' : 'days in a row'}
              </T>
            </Part>
          ) : null}
        </Pressable>
      </ScrollView>
    </Pressable>
  );
}

/** A soft light behind the title, in the colour of the day. */
function Glow({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={styles.glow}>
      <Svg width={GLOW} height={GLOW}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={0.38} />
            <Stop offset="0.55" stopColor={color} stopOpacity={0.14} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill="url(#glow)" />
      </Svg>
    </View>
  );
}
const GLOW = 380;

/** Paper under the ink, and the words above both. */
const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg, overflow: 'hidden' },
  drop: { position: 'absolute', overflow: 'hidden' },
  wash: { ...StyleSheet.absoluteFill, opacity: 0.13 },
  edge: { ...StyleSheet.absoluteFill, borderWidth: 26, opacity: 0.2 },
  body: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: space.xxxl },
  stack: { alignItems: 'center', gap: space.huge },
  part: { alignItems: 'center', alignSelf: 'stretch' },
  title: { fontFamily: SERIF, fontSize: 30, lineHeight: 39 },
  glow: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  did: { gap: space.m, alignItems: 'flex-start' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  face: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  shrink: { flexShrink: 1 },
  run: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  number: { ...MIDDLE, color: colors.flame, fontVariant: ['tabular-nums'] },
});
