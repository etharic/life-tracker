import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, Defs, Line, LinearGradient, Rect, Stop } from 'react-native-svg';

import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { appleSpring } from '@/ui/motion';
import { T } from '@/ui/text';
import { colors, space, usePalette } from '@/ui/theme';

import { turnBy } from './paper';

const W = 176;
const H = 148;
const DIAL = 78;
/** A light click for every number the dial passes. */
const STEP = 30;
const SWING = appleSpring(0.75);
const HOME = appleSpring(0.5);

/**
 * The safe a sealed voice note waits in. Until its day the door only says how long. On the day,
 * the dial is turned once round with a finger, clicking, and the door swings open; there is no
 * number to know. A tap opens it as well. `shuts`: a note has just been sealed, and the door
 * closes on it.
 */
export function Safe({
  days,
  canOpen,
  shuts,
  onOpen,
  onLocked,
}: {
  days: number;
  canOpen: boolean;
  shuts?: boolean;
  onOpen?: () => void;
  /** Tapped before its day. */
  onLocked?: () => void;
}) {
  const p = usePalette();
  const reduced = useReducedMotion();
  // 0 shut, 1 open; and how far the dial has been turned, in degrees.
  const door = useSharedValue(shuts && !reduced ? 1 : 0);
  const turned = useSharedValue(0);
  const last = useSharedValue(0);
  const opened = useSharedValue(false);
  const told = useRef(false);

  useEffect(() => {
    if (!shuts || reduced) return;
    door.set(withDelay(250, withTiming(0, { duration: 420, easing: Easing.in(Easing.quad) })));
    turned.set(withDelay(680, withTiming(-150, { duration: 600, easing: Easing.out(Easing.cubic) })));
    const t = setTimeout(haptic.success, 670);
    return () => clearTimeout(t);
  }, [shuts, reduced, door, turned]);

  const done = () => {
    if (told.current) return;
    told.current = true;
    onOpen?.();
  };
  const open = () => {
    'worklet';
    if (opened.get()) return;
    opened.set(true);
    scheduleOnRN(haptic.success);
    door.set(withSpring(1, SWING, (f) => f && scheduleOnRN(done)));
  };
  const openByTap = () => {
    'worklet';
    if (opened.get()) return;
    turned.set(
      withTiming(360, { duration: reduced ? 1 : 650, easing: Easing.inOut(Easing.quad) }, (f) => {
        'worklet';
        if (f) open();
      }),
    );
  };
  useAnimatedReaction(
    () => Math.floor(turned.get() / STEP),
    (now, before) => {
      if (before !== null && now !== before && !shuts) scheduleOnRN(haptic.select);
    },
  );
  const angle = (x: number, y: number) => {
    'worklet';
    return (Math.atan2(y - DIAL / 2, x - DIAL / 2) * 180) / Math.PI;
  };
  const pan = usePanGesture({
    enabled: canOpen,
    minDistance: 4,
    onActivate: (e) => {
      'worklet';
      last.set(angle(e.x, e.y));
    },
    onUpdate: (e) => {
      'worklet';
      if (opened.get()) return;
      const a = angle(e.x, e.y);
      turned.set(turned.get() + turnBy(last.get(), a));
      last.set(a);
      // Once round, either way.
      if (Math.abs(turned.get()) >= 330) open();
    },
    onDeactivate: () => {
      'worklet';
      if (!opened.get()) turned.set(withSpring(0, HOME));
    },
  });
  const locked = () => onLocked?.();
  const tap = useTapGesture({
    onDeactivate: () => {
      'worklet';
      if (canOpen) openByTap();
      else scheduleOnRN(locked);
    },
  });
  const gesture = useSimultaneousGestures(pan, tap);

  const swing = useAnimatedStyle(() => ({
    transformOrigin: [0, H / 2, 0],
    opacity: reduced ? 1 - door.get() : interpolate(door.get(), [0, 0.9, 1], [1, 1, 0.92]),
    transform: reduced ? [] : [{ perspective: 700 }, { rotateY: `${-108 * door.get()}deg` }],
  }));
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turned.get()}deg` }] }));
  const line = `${days} ${days === 1 ? 'day' : 'days'}`;
  return (
    <View
      style={styles.safe}
      accessible
      accessibilityRole="button"
      accessibilityLabel={canOpen ? 'The safe can be opened today' : `The safe opens in ${line}`}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => (canOpen ? openByTap() : locked())}
    >
      {/* Inside: dark, with the note waiting. */}
      <View style={[styles.box, styles.hollow]}>
        <Icon name="waveform" size={34} color={colors.flame} weight="medium" />
      </View>
      <Animated.View style={[styles.box, swing]}>
        <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="door" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={p.fill} />
              <Stop offset="1" stopColor={p.track} />
            </LinearGradient>
          </Defs>
          <Rect
            x={1}
            y={1}
            width={W - 2}
            height={H - 2}
            rx={14}
            fill="url(#door)"
            stroke={p.boxBorder}
            strokeWidth={2}
          />
          <Rect
            x={9}
            y={9}
            width={W - 18}
            height={H - 18}
            rx={9}
            fill="none"
            stroke={p.boxBorder}
            strokeOpacity={0.6}
          />
          {[34, H - 34].map((y) => (
            <Rect key={y} x={-3} y={y - 11} width={8} height={22} rx={3} fill={p.boxBorder} />
          ))}
          {/* The handle. */}
          <Rect x={W - 34} y={H / 2 - 26} width={8} height={40} rx={4} fill={p.boxBorder} />
        </Svg>
        <GestureDetector gesture={gesture}>
          <View style={styles.dialPlace}>
            <Animated.View style={spin}>
              <Svg width={DIAL} height={DIAL}>
                <Circle
                  cx={DIAL / 2}
                  cy={DIAL / 2}
                  r={DIAL / 2 - 1}
                  fill={p.surface}
                  stroke={p.boxBorder}
                  strokeWidth={2}
                />
                {Array.from({ length: 24 }, (_, i) => {
                  const a = (i / 24) * 2 * Math.PI;
                  const r = DIAL / 2 - 5;
                  const l = i % 2 ? 3 : 6;
                  return (
                    <Line
                      key={i}
                      x1={DIAL / 2 + Math.sin(a) * r}
                      y1={DIAL / 2 - Math.cos(a) * r}
                      x2={DIAL / 2 + Math.sin(a) * (r - l)}
                      y2={DIAL / 2 - Math.cos(a) * (r - l)}
                      stroke={i === 0 ? p.accent : p.ink3}
                      strokeWidth={i === 0 ? 3 : 1.5}
                      strokeLinecap="round"
                    />
                  );
                })}
                <Circle cx={DIAL / 2} cy={DIAL / 2} r={15} fill={p.accentStrong} />
                <Line
                  x1={DIAL / 2}
                  y1={DIAL / 2 - 10}
                  x2={DIAL / 2}
                  y2={DIAL / 2 + 10}
                  stroke={p.onAccent}
                  strokeWidth={4}
                  strokeLinecap="round"
                />
              </Svg>
            </Animated.View>
          </View>
        </GestureDetector>
        <View style={styles.words} pointerEvents="none">
          <T variant="footnote" weight="600" tone="ink2" chrome style={styles.tabular}>
            {canOpen ? 'Turn the dial' : line}
          </T>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { width: W, height: H, alignSelf: 'center', marginVertical: space.s },
  box: { position: 'absolute', width: W, height: H, borderRadius: 14 },
  hollow: { backgroundColor: '#1B130D', alignItems: 'center', justifyContent: 'center' },
  dialPlace: { position: 'absolute', left: (W - DIAL) / 2, top: 20 },
  words: { position: 'absolute', left: 0, right: 0, bottom: 20, alignItems: 'center' },
  tabular: { fontVariant: ['tabular-nums'] },
});
