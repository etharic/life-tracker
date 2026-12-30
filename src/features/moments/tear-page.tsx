import { useState, type Ref, useImperativeHandle } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Line, Path } from 'react-native-svg';

import { addMonths, dayOfWeek, daysInMonth, firstOfMonth, monthName } from '@/domain/dates';
import type { MonthId } from '@/domain/types';
import { landing } from '@/ui/gesture-math';
import { haptic } from '@/ui/haptics';
import { appleSpring } from '@/ui/motion';
import { T } from '@/ui/text';
import { colors, space, usePalette } from '@/ui/theme';

import { tornPage } from './paper';

const BACK = appleSpring(0.4);
/** A light click for every few holes that give. */
const HOLES = 16;
const BIND = 34;

export interface Tear {
  tear: () => void;
}

/**
 * The month as a page of a wall calendar. A finger drawn along its dotted line tears it, from the
 * side it starts on: the loose part sinks and turns about the holes that still hold. Past the
 * middle, or with a flick, the rest gives way, the page falls, and the next month hangs there.
 */
export function TearPage({ month, onTorn, ref }: { month: MonthId; onTorn: () => void; ref?: Ref<Tear> }) {
  const screen = useWindowDimensions();
  const reduced = useReducedMotion();
  const w = Math.min(320, screen.width - 72);
  const h = Math.min(380, screen.height * 0.46);
  // How far along the line, 0 to 1; from which side; and then how far it has fallen.
  const torn = useSharedValue(0);
  const side = useSharedValue(1);
  const fall = useSharedValue(0);
  const from = useSharedValue(0);
  const [gone, setGone] = useState(false);

  const over = () => {
    if (gone) return;
    setGone(true);
    onTorn();
  };
  const drop = () => {
    'worklet';
    scheduleOnRN(haptic.success);
    fall.set(
      withTiming(1, { duration: 520, easing: Easing.bezier(0.45, 0, 0.85, 0.6) }, (f) => {
        if (f) scheduleOnRN(over);
      }),
    );
  };
  const rest = (ms: number) => {
    'worklet';
    torn.set(
      withTiming(1, { duration: ms, easing: Easing.inOut(Easing.quad) }, (f) => {
        if (f) drop();
      }),
    );
  };
  const start = () => {
    if (gone || fall.get() > 0) return;
    if (reduced) {
      haptic.success();
      fall.set(withTiming(1, { duration: 300 }, (f) => f && scheduleOnRN(over)));
    } else rest(520 * (1 - torn.get()));
  };
  useImperativeHandle(ref, () => ({ tear: start }));

  useAnimatedReaction(
    () => Math.floor(torn.get() * HOLES),
    (now, before) => {
      if (before !== null && now > before && now < HOLES) scheduleOnRN(haptic.select);
    },
  );
  const pan = usePanGesture({
    enabled: !gone && !reduced,
    activeOffsetX: [-8, 8],
    onActivate: (e) => {
      'worklet';
      if (torn.get() < 0.02) side.set(e.translationX > 0 ? 1 : -1);
      from.set(torn.get());
    },
    onUpdate: (e) => {
      'worklet';
      if (fall.get() > 0) return;
      // Paper that is torn stays torn: it only goes on.
      torn.set(Math.max(torn.get(), Math.min(1, from.get() + (side.get() * e.translationX) / (w * 0.9))));
      if (torn.get() >= 1) drop();
    },
    onDeactivate: (e) => {
      'worklet';
      if (fall.get() > 0) return;
      const to = landing(torn.get(), (side.get() * e.velocityX) / w);
      if (to > 0.55) rest(260 * (1 - torn.get()) + 40);
      else torn.set(withSpring(torn.get(), BACK));
    },
  });

  const page = useAnimatedStyle(() => {
    const v = torn.get();
    const f = fall.get();
    // It hangs from what still holds at the far side.
    const hang = interpolate(v, [0, 1], [0, 9]) + 16 * f;
    return {
      transformOrigin: [side.get() > 0 ? w : 0, 0, 0],
      opacity: reduced ? 1 - f : interpolate(f, [0, 0.85, 1], [1, 1, 0]),
      transform: reduced
        ? []
        : [
            { translateY: f * screen.height * 0.75 },
            { translateX: side.get() * -30 * f },
            { rotate: `${side.get() * -hang}deg` },
          ],
    };
  });
  const lifted = useAnimatedStyle(() => ({ shadowOpacity: 0.1 + 0.16 * Math.min(1, torn.get() * 2) }));

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={gone ? `${monthName(addMonths(month, 1))} is next` : `The page of ${monthName(month)}`}
      accessibilityActions={gone ? undefined : [{ name: 'activate', label: 'Tear it off' }]}
      onAccessibilityAction={start}
    >
      <View style={{ width: w, height: h + BIND }}>
        <View style={[styles.next, { top: BIND, height: h }]}>
          <Sheet month={addMonths(month, 1)} w={w} h={h} />
        </View>
        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.page, { top: BIND, width: w, height: h }, lifted, page]}>
            <Sheet month={month} w={w} h={h} top />
          </Animated.View>
        </GestureDetector>
        {/* The binding everything hangs from. */}
        <View style={styles.binding} pointerEvents="none">
          <View style={styles.nail} />
          <View style={styles.nail} />
        </View>
      </View>
    </View>
  );
}

function Sheet({ month, w, h, top }: { month: MonthId; w: number; h: number; top?: boolean }) {
  const p = usePalette();
  const first = (dayOfWeek(firstOfMonth(month)) + 6) % 7;
  const n = daysInMonth(month);
  const cell = (w - 2 * space.l) / 7;
  return (
    <View style={{ width: w, height: h }}>
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Path d={tornPage(w, h)} fill={p.surface} stroke={p.hairline} strokeWidth={1} />
        {top ? (
          <Line
            x1={6}
            x2={w - 6}
            y1={5}
            y2={5}
            stroke={p.boxBorder}
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray="0.1 6"
          />
        ) : null}
      </Svg>
      <View style={styles.sheet}>
        <T variant="pageTitle" center tone="accent">
          {monthName(month)}
        </T>
        <T variant="subhead" tone="ink2" center>
          {month.slice(0, 4)}
        </T>
        <View style={styles.grid}>
          {Array.from({ length: first + n }, (_, i) => (
            <View key={i} style={{ width: cell, height: Math.min(cell, (h - 130) / 6), justifyContent: 'center' }}>
              <T variant="subhead" chrome center tone={i % 7 > 4 ? 'accent' : 'ink'} style={styles.tabular}>
                {i < first ? '' : i - first + 1}
              </T>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingTop: space.xl },
  next: { position: 'absolute' },
  page: {
    position: 'absolute',
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 5 },
  },
  binding: {
    position: 'absolute',
    top: 0,
    left: -6,
    right: -6,
    height: BIND + 3,
    borderRadius: 6,
    backgroundColor: colors.accentStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  nail: { width: 9, height: 9, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.28)' },
  sheet: { flex: 1, padding: space.l, paddingTop: space.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.m },
  tabular: { fontVariant: ['tabular-nums'] },
});
