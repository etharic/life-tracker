import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  interpolate,
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { feeling, FEELINGS } from '../domain/feelings';
import { TextAction } from './controls';
import { landing } from './gesture-math';
import { haptic } from './haptics';
import { Icon } from './icon';
import { Press } from './press';
import { appleSpring, RM } from './motion';
import { T } from './text';
import { BIG, colors, MIDDLE, space, usePalette } from './theme';

const ORB = 132;
const COMPACT_ORB = 96;
const THUMB = 30;
const STOPS = FEELINGS.map((f) => f.score);
const HUES = FEELINGS.map((f) => f.color);
const SNAP = appleSpring(0.3);
/** The orb's contents trade places softly: no bounce, a little slower than the orb itself. */
const SWAP = appleSpring(0.36);
/** How many steps a flick can add. */
const CARRY = 2;
/** A ring of the feeling's colour leaving the orb, as a ripple leaves where a stone fell. */
const RIPPLE_MS = 760;
const RIPPLE_EASE = Easing.bezier(0.23, 1, 0.32, 1);
// The name fades in place (opacity only, so it is kept under Reduce Motion).
const nameIn = FadeIn.duration(160).reduceMotion(ReduceMotion.Never);
const nameOut = FadeOut.duration(110).reduceMotion(ReduceMotion.Never);

/**
 * How the day felt, as one dial (after Apple's State of Mind): drag along the scale and the orb
 * above takes on that feeling's colour and grows as the day gets better, with a light tick at each
 * of the eleven steps. A tap on the scale jumps there. Nothing is saved until the finger lifts.
 *
 * The orb glows in its colour, in two soft layers, and every step sends a ring of that colour out
 * from it, so the change is felt where the eye already is. On Today (`question`), the empty orb
 * asks the question itself; once the day is rated the question gives way to the number, and the
 * feeling's name sits between the scale's ends, taking no line of its own.
 */
export function FeelingDial({
  value,
  onChange,
  question,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  /** Today's compact dial: the question inside the empty orb, the name between the scale's ends. */
  question?: string;
}) {
  const p = usePalette();
  const compact = !!question;
  const size = compact ? COMPACT_ORB : ORB;
  const ring = { width: size, height: size, borderRadius: size / 2 };
  const [width, setWidth] = useState(0);
  // The step under the finger while dragging; the saved value otherwise.
  const [live, setLive] = useState<number | null>(null);
  const shown = live ?? value;
  const f = feeling(shown);
  const pos = useSharedValue(value ?? 5);
  const set = useSharedValue(value == null ? 0 : 1);
  // What the orb shows: 0 the question, 1 the number. Follows the finger while dragging.
  const rated = useSharedValue(value == null ? 0 : 1);
  const ripple = useSharedValue(1);
  useEffect(() => {
    pos.set(withSpring(value ?? 5, SNAP));
    set.set(withSpring(value == null ? 0 : 1, SNAP));
    rated.set(withSpring(value == null ? 0 : 1, SWAP));
  }, [value, pos, set, rated]);

  const pulse = () => {
    ripple.set(
      withSequence(
        withTiming(0, { duration: 0 }),
        withTiming(1, { duration: RIPPLE_MS, easing: RIPPLE_EASE, reduceMotion: RM }),
      ),
    );
  };
  const step = (s: number) => {
    haptic.select();
    setLive(s);
    rated.set(withSpring(1, SWAP));
    pulse();
  };
  const commit = (s: number) => {
    setLive(null);
    if (s !== value) onChange(s);
  };

  const track = Math.max(1, width - THUMB);
  const toPos = (x: number) => {
    'worklet';
    return Math.min(10, Math.max(0, ((x - THUMB / 2) / track) * 10));
  };
  const pan = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    maxPointers: 1,
    onActivate: (e) => {
      'worklet';
      set.set(withSpring(1, SNAP));
      const v = toPos(e.x);
      pos.set(v);
      scheduleOnRN(step, Math.round(v));
    },
    onUpdate: (e) => {
      'worklet';
      const before = Math.round(pos.get());
      const v = toPos(e.x);
      pos.set(v);
      if (Math.round(v) !== before) scheduleOnRN(step, Math.round(v));
    },
    onDeactivate: (e) => {
      'worklet';
      // A flick carries on a little, never more than two steps from the finger.
      const here = Math.round(pos.get());
      const v = (e.velocityX / track) * 10;
      const aim = Math.round(landing(pos.get(), v, 0.985));
      const s = Math.min(10, Math.max(0, here - CARRY, Math.min(here + CARRY, aim)));
      pos.set(withSpring(s, { ...SNAP, velocity: v }));
      if (s !== here) scheduleOnRN(step, s);
      scheduleOnRN(commit, s);
    },
  });
  const tap = useTapGesture({
    onActivate: (e) => {
      'worklet';
      const s = Math.round(toPos(e.x));
      set.set(withSpring(1, SNAP));
      pos.set(withSpring(s, SNAP));
      scheduleOnRN(step, s);
      scheduleOnRN(commit, s);
    },
  });
  const gesture = useExclusiveGestures(pan, tap);

  const hue = () => {
    'worklet';
    return interpolateColor(pos.get(), STOPS, HUES);
  };
  const orb = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(set.get(), [0, 1], [p.fill, hue()]),
    transform: [
      {
        scale:
          interpolate(pos.get(), [0, 10], [0.8, 1.04]) * interpolate(set.get(), [0, 1], [compact ? 1.08 : 0.92, 1]),
      },
    ],
  }));
  // The glow: a near layer and a far one, both in the feeling's colour, so it fades out softly
  // rather than ending at an edge. It widens as the day gets better.
  const glowNear = useAnimatedStyle(() => ({
    backgroundColor: hue(),
    opacity: 0.24 * set.get(),
    transform: [{ scale: interpolate(pos.get(), [0, 10], [1.02, 1.2]) }],
  }));
  const glowFar = useAnimatedStyle(() => ({
    backgroundColor: hue(),
    opacity: 0.1 * set.get(),
    transform: [{ scale: interpolate(pos.get(), [0, 10], [1.1, 1.42]) }],
  }));
  const rippleRing = useAnimatedStyle(() => ({
    borderColor: hue(),
    opacity: 0.55 * (1 - ripple.get()) * set.get(),
    transform: [{ scale: interpolate(ripple.get(), [0, 1], [0.96, 1.65]) }],
  }));
  // The question leaves as the number arrives: each fades and settles past the other.
  const questionStyle = useAnimatedStyle(() => ({
    opacity: 1 - rated.get(),
    transform: [{ scale: interpolate(rated.get(), [0, 1], [1, 0.9]) }],
  }));
  const scoreStyle = useAnimatedStyle(() => ({
    opacity: rated.get(),
    transform: [{ scale: interpolate(rated.get(), [0, 1], [1.12, 1]) }],
  }));
  const thumb = useAnimatedStyle(() => ({
    opacity: interpolate(set.get(), [0, 1], [0.55, 1]),
    borderColor: hue(),
    transform: [{ translateX: (pos.get() / 10) * track }],
  }));

  const adjust = (d: number) => {
    // Unset, either direction starts in the middle.
    const s = value == null ? 5 : Math.min(10, Math.max(0, value + d));
    haptic.select();
    pulse();
    onChange(s);
  };
  const clear = () => {
    haptic.select();
    onChange(null);
  };

  return (
    <View
      style={compact ? styles.wrapCompact : styles.wrap}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={question ?? 'How did the day feel'}
      accessibilityValue={f ? { min: 0, max: 10, now: f.score, text: `${f.score}, ${f.name}` } : { text: 'Not chosen' }}
      accessibilityActions={[
        { name: 'increment' },
        { name: 'decrement' },
        ...(value != null ? [{ name: 'clear', label: 'Clear the feeling' }] : []),
      ]}
      onAccessibilityAction={(e) => {
        const a = e.nativeEvent.actionName;
        if (a === 'clear') onChange(null);
        else adjust(a === 'increment' ? 1 : -1);
      }}
    >
      <View style={[styles.stage, { height: size * (compact ? 1.32 : 1.28) }]}>
        <Animated.View pointerEvents="none" style={[styles.layer, ring, glowFar]} />
        <Animated.View pointerEvents="none" style={[styles.layer, ring, glowNear]} />
        <Animated.View pointerEvents="none" style={[styles.layer, styles.ripple, ring, rippleRing]} />
        <Animated.View style={[styles.orb, ring, orb, !f && { borderColor: p.hairline, borderWidth: 1.5 }]}>
          {compact ? (
            <Animated.View style={[styles.fill, questionStyle]}>
              <T
                variant="footnote"
                weight="600"
                tone="ink2"
                maxFontSizeMultiplier={1.15}
                style={[styles.center, { maxWidth: size - 22 }]}
              >
                {question}
              </T>
            </Animated.View>
          ) : !f ? (
            <T variant="footnote" tone="ink2" chrome style={[styles.center, { maxWidth: size - 40 }]}>
              Drag or tap the scale
            </T>
          ) : null}
          {f ? (
            <Animated.View style={[styles.fill, compact ? scoreStyle : undefined]}>
              <T variant="pageTitle" chrome style={[compact ? styles.scoreSmall : styles.score, { color: f.on }]}>
                {String(f.score)}
              </T>
            </Animated.View>
          ) : null}
        </Animated.View>
      </View>
      {compact ? null : (
        <View style={styles.nameRow}>
          {f ? (
            <T variant="title3" weight="600" style={styles.center} accessibilityLiveRegion="polite">
              {f.name}
            </T>
          ) : (
            <T variant="subhead" tone="ink2" style={styles.center}>
              Not chosen yet
            </T>
          )}
        </View>
      )}
      <GestureDetector gesture={gesture}>
        <View style={[styles.hit, compact && styles.hitCompact]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {/* Eleven solid steps, one per feeling: no blend between them. */}
          <View style={styles.steps}>
            {HUES.map((h, i) => (
              <View key={i} style={[styles.step, { backgroundColor: h }]} />
            ))}
          </View>
          <Animated.View style={[styles.thumb, { backgroundColor: p.surface }, thumb]} />
        </View>
      </GestureDetector>
      <View style={styles.ends}>
        <T variant="caption" tone="ink2" narrow>
          {compact ? '0 worst' : '0 worst day ever'}
        </T>
        {compact ? (
          // The feeling's name, between the ends, with a small clear mark: no line of its own.
          f ? (
            <Animated.View key={f.name} entering={nameIn} exiting={nameOut} style={styles.name}>
              <T variant="footnote" weight="600" accessibilityLiveRegion="polite" numberOfLines={1}>
                {f.name}
              </T>
              {value != null && live == null ? (
                <Press onPress={clear} hitSlop={10} accessibilityLabel="Clear the feeling" style={styles.clear}>
                  <Icon name="xmark" size={9} color={colors.ink2} weight="bold" />
                </Press>
              ) : null}
            </Animated.View>
          ) : null
        ) : value != null ? (
          <TextAction title="Clear" tone="ink2" onPress={clear} accessibilityLabel="Clear the feeling" />
        ) : null}
        <T variant="caption" tone="ink2" narrow>
          {compact ? '10 best' : '10 best day ever'}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.m },
  wrapCompact: { gap: space.xs },
  stage: { alignItems: 'center', justifyContent: 'center' },
  layer: { position: 'absolute' },
  ripple: { borderWidth: 2, backgroundColor: 'transparent' },
  orb: {
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.edge,
    borderWidth: 1,
  },
  // The question and the number lie one on the other in the orb, and trade places.
  fill: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  score: { ...BIG, fontVariant: ['tabular-nums'] },
  scoreSmall: { ...MIDDLE, fontVariant: ['tabular-nums'] },
  center: { textAlign: 'center' },
  nameRow: { alignItems: 'center', minHeight: 30 },
  hit: { height: 48, justifyContent: 'center' },
  hitCompact: { height: 40 },
  steps: { flexDirection: 'row', gap: 2, height: 12, marginHorizontal: THUMB / 2 - 6 },
  step: { flex: 1, borderRadius: 3, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.edge },
  thumb: {
    position: 'absolute',
    left: 0,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 4,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  ends: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 22 },
  name: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexShrink: 1 },
  clear: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
