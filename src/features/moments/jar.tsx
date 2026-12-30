import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { ClipPath, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { haptic } from '@/ui/haptics';
import { appleSpring } from '@/ui/motion';
import { T } from '@/ui/text';
import { colors, space, usePalette } from '@/ui/theme';

import { jarOf } from './paper';
import { lastSeen, setSeen } from './seen-once';

const W = 116;
const H = 138;
/** The inside of the glass, where coins can be. */
const TOP = 34;
const FLOOR = H - 9;
const GLASS =
  'M30 6 H86 V16 C86 24 104 26 104 44 V118 C104 128 98 133 88 133 H28 C18 133 12 128 12 118 V44 C12 26 30 24 30 16 Z';
const INSIDE =
  'M33 14 V18 C33 27 15 29 15 45 V117 C15 126 20 130 28 130 H88 C96 130 101 126 101 117 V45 C101 29 83 27 83 18 V14 Z';
/** Never one coin per hour: at most this many fall, however much was added. */
const FALLING = 6;
const FILL = appleSpring(0.7);

/** A coin on its side, as it lies on the others. */
function Coin({ x, y, tint, edge }: { x: number; y: number; tint: string; edge: string }) {
  return (
    <G>
      <Ellipse cx={x} cy={y + 3} rx={12} ry={4.6} fill={edge} />
      <Ellipse cx={x} cy={y} rx={12} ry={4.6} fill={tint} />
      <Ellipse cx={x} cy={y} rx={7.5} ry={2.6} fill="none" stroke={edge} strokeWidth={1} />
    </G>
  );
}

function Falling({ i, of, to, tint, edge }: { i: number; of: number; to: number; tint: string; edge: string }) {
  const y = useSharedValue(-24);
  const x = W / 2 + ((i * 37) % 44) - 22;
  useEffect(() => {
    const wait = 420 + i * 130;
    y.set(
      withDelay(
        wait,
        withSequence(
          withTiming(to, { duration: 300, easing: Easing.in(Easing.quad) }),
          withTiming(to - 5, { duration: 70, easing: Easing.out(Easing.quad) }),
          withTiming(to, { duration: 80, easing: Easing.in(Easing.quad) }),
        ),
      ),
    );
    const t = setTimeout(() => (i === of - 1 ? haptic.commit() : haptic.select()), wait + 300);
    return () => clearTimeout(t);
  }, [i, of, to, y]);
  const fall = useAnimatedStyle(() => ({ opacity: y.get() > -20 ? 1 : 0, transform: [{ translateY: y.get() }] }));
  return (
    <Animated.View style={[styles.coin, { left: x - 13 }, fall]}>
      <Svg width={26} height={14}>
        <Coin x={13} y={5} tint={tint} edge={edge} />
      </Svg>
    </Animated.View>
  );
}

/**
 * A jar that fills towards the next mark. What was added since it was last looked at drops in as a
 * few coins; the glass then holds a level with some coins lying on top, so it costs the same with
 * ten in it as with a thousand.
 */
export function Jar({
  id,
  value,
  marks,
  unit,
}: {
  /** What it counts, to remember how full it was. */
  id: string;
  value: number;
  marks: readonly number[];
  /** "hours", "noes". */
  unit: (n: number) => string;
}) {
  const p = usePalette();
  const reduced = useReducedMotion();
  const [before] = useState(() => Math.min(value, lastSeen(`jar:${id}`) ?? value));
  const { to, full } = jarOf(value, marks);
  const old = Math.min(full, jarOf(before, marks).to === to ? before / to : 0);
  const added = value - before;
  const coins = reduced || added <= 0 ? 0 : Math.min(FALLING, Math.ceil(added));
  const level = (f: number) => FLOOR - (FLOOR - TOP) * f;
  const top = useSharedValue(coins ? level(old) : level(full));
  useEffect(() => {
    setSeen(`jar:${id}`, value);
    top.set(coins ? withDelay(720 + coins * 60, withSpring(level(full), FILL)) : level(full));
    // `level` only depends on constants.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, value, full, coins, top]);
  const heap = useAnimatedStyle(() => ({ transform: [{ translateY: top.get() }] }));
  const tint = p.accent;
  const text = `${unit(value)} of ${to}`;
  return (
    <View style={styles.wrap} accessible accessibilityLabel={text}>
      <View style={styles.jar}>
        <View style={styles.inside}>
          <Animated.View style={[styles.heap, heap]}>
            <Svg width={W} height={H}>
              <Defs>
                <LinearGradient id="gold" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={p.accent} stopOpacity={0.62} />
                  <Stop offset="0.45" stopColor={p.accent} stopOpacity={0.42} />
                  <Stop offset="1" stopColor={p.accent} stopOpacity={0.7} />
                </LinearGradient>
              </Defs>
              {value > 0 ? (
                <>
                  <Rect x={0} y={6} width={W} height={H} fill="url(#gold)" />
                  {/* The coins seen through the glass: a few lines, the same however many there are. */}
                  {Array.from({ length: 9 }, (_, i) => (
                    <Path
                      key={i}
                      d={`M${14 + ((i * 31) % 30)} ${22 + i * 11} h${26 + ((i * 17) % 22)}`}
                      stroke={p.surface}
                      strokeOpacity={0.35}
                      strokeWidth={1.5}
                      strokeLinecap="round"
                    />
                  ))}
                  <Coin x={30} y={6} tint={tint} edge={p.flame} />
                  <Coin x={86} y={5} tint={tint} edge={p.flame} />
                  <Coin x={58} y={3} tint={tint} edge={p.flame} />
                </>
              ) : null}
            </Svg>
          </Animated.View>
          {Array.from({ length: coins }, (_, i) => (
            <Falling key={i} i={i} of={coins} to={level(old) - 4} tint={tint} edge={p.flame} />
          ))}
        </View>
        <Svg width={W} height={H} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <ClipPath id="outside">
              <Path clipRule="evenodd" d={`M0 0 H${W} V${H} H0 Z ${INSIDE}`} />
            </ClipPath>
          </Defs>
          {/* What would stick out at the shoulders is behind the page, not in the glass. */}
          <Rect width={W} height={H} fill={p.bg} clipPath="url(#outside)" />
          <Path d={GLASS} fill={p.ink} fillOpacity={0.03} stroke={p.boxBorder} strokeWidth={2} />
          <Rect x={26} y={3} width={64} height={9} rx={4} fill={p.fill} stroke={p.boxBorder} strokeWidth={1.5} />
          <Path d="M22 50 V108" stroke={p.surface} strokeOpacity={0.75} strokeWidth={4} strokeLinecap="round" />
        </Svg>
      </View>
      <View style={styles.words}>
        <T variant="title3" style={styles.tabular}>
          {unit(value)}
        </T>
        <T variant="subhead" tone="ink2" style={styles.tabular}>{`The jar is full at ${to}`}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: space.xl, paddingVertical: space.s },
  jar: { width: W, height: H },
  inside: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  heap: { position: 'absolute', top: 0, left: 0 },
  coin: { position: 'absolute', top: 0 },
  words: { flex: 1, gap: 2 },
  tabular: { fontVariant: ['tabular-nums'], color: colors.ink },
});
