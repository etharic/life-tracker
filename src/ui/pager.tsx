import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { landing, rubber } from './gesture-math';
import { appleSpring } from './motion';
import { GUTTER } from './theme';

/** One page to the next: under 0.3 s to the eye, no overshoot. */
const TURN = appleSpring(0.34);
/** A touch this close to the left edge belongs to the system's own way back. */
const BACK_EDGE = 32;
/** The pages on either side are made ready once the page itself has been drawn. */
const READY_MS = 350;

interface Props {
  /** The page shown. Any whole number: days and months count from today. */
  index: number;
  onIndex?: (i: number) => void;
  min?: number;
  max?: number;
  /** Follows a finger sideways. Off, it only moves when `index` changes (step by step pages). */
  swipe?: boolean;
  /**
   * The pages lie inside a page that scrolls and are as tall as what is on them; the height goes from one's to the
   * other's along with the finger. Without it they fill the room there is, and each scrolls by itself.
   */
  fit?: boolean;
  render: (i: number) => ReactNode;
}

/**
 * Pages side by side, all placed by one value (which page, and how far between two). A button and
 * a finger move that same value, so a page still sliding can be caught, turned round or sent on
 * without a jump. Only the page shown is kept, with the ones beside it when they can be swiped to.
 */
export function Pager({ index, onIndex, min = -Infinity, max = Infinity, swipe, fit, render }: Props) {
  const { width } = useWindowDimensions();
  const at = useSharedValue(index);
  const goal = useSharedValue(index);
  const from = useSharedValue(index);
  const moved = useSharedValue(false);
  const limits = useSharedValue({ min, max });
  useEffect(() => limits.set({ min, max }), [min, max, limits]);

  // The pages being passed over stay until everything is still.
  const [span, setSpan] = useState({ from: index, to: index });
  if (index < span.from || index > span.to) setSpan({ from: Math.min(index, span.from), to: Math.max(index, span.to) });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!swipe) return;
    const t = setTimeout(() => setReady(true), READY_MS);
    return () => clearTimeout(t);
  }, [swipe]);

  const still = (i: number) => {
    if (i === goal.get()) setSpan({ from: i, to: i });
  };
  const turn = (to: number, velocity?: number) => {
    'worklet';
    goal.set(to);
    at.set(
      withSpring(to, velocity === undefined ? TURN : { ...TURN, velocity }, (finished) => {
        if (finished) scheduleOnRN(still, to);
      }),
    );
  };
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (goal.get() !== index) turn(index);
    // `turn` only touches shared values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const settled = (to: number) => {
    if (to !== index) onIndex?.(to);
  };
  const pan = usePanGesture({
    enabled: !!swipe,
    activeOffsetX: [-14, 14],
    failOffsetY: [-12, 12],
    maxPointers: 1,
    hitSlop: { left: -BACK_EDGE },
    // Touching pages that still move stops them under the finger.
    onBegin: () => {
      'worklet';
      if (Math.abs(at.get() - goal.get()) > 0.004) cancelAnimation(at);
      moved.set(false);
      from.set(at.get());
    },
    onUpdate: (e) => {
      'worklet';
      const l = limits.get();
      const raw = from.get() - e.translationX / width;
      at.set(raw < l.min ? l.min - rubber(l.min - raw, 1) : raw > l.max ? l.max + rubber(raw - l.max, 1) : raw);
    },
    onDeactivate: (e) => {
      'worklet';
      moved.set(true);
      const l = limits.get();
      const v = -e.velocityX / width;
      // Never further than one page from where the finger took hold.
      const home = Math.round(from.get());
      const aim = e.canceled ? goal.get() : Math.round(landing(at.get(), v));
      const to = Math.max(l.min, Math.min(l.max, Math.max(home - 1, Math.min(home + 1, aim))));
      turn(to, v);
      scheduleOnRN(settled, to);
    },
    // Touched and let go without a swipe: it goes on to where it was going.
    onFinalize: () => {
      'worklet';
      if (!moved.get() && at.get() !== goal.get()) turn(goal.get());
    },
  });

  // How tall each page is, as they are drawn. Until the first is known it simply takes its room.
  const tall = useSharedValue<Record<number, number>>({});
  const [known, setKnown] = useState(false);
  // Kept here too: several pages report at once, and a shared value read back right after is still the one before.
  const heights = useRef<Record<number, number>>({});
  const measured = (i: number, h: number) => {
    heights.current = { ...heights.current, [i]: h };
    tall.set(heights.current);
    if (i === index) setKnown(true);
  };
  const room = useAnimatedStyle(() => {
    if (!fit) return {};
    const all = tall.get();
    const v = at.get();
    const a = Math.floor(v);
    const near = all[Math.round(v)] ?? all[goal.get()];
    const from = all[a] ?? near;
    const to = all[a + 1] ?? near;
    return from === undefined || to === undefined ? {} : { height: from + (to - from) * (v - a) };
  });

  const lo = Math.max(min, swipe && ready ? Math.min(span.from, index - 1) : span.from);
  const hi = Math.min(max, swipe && ready ? Math.max(span.to, index + 1) : span.to);
  const pages = Array.from({ length: hi - lo + 1 }, (_, k) => lo + k);
  const body = (
    <Animated.View style={fit ? [styles.fit, room] : styles.fill}>
      {pages.map((i) => (
        <Page
          key={i}
          i={i}
          at={at}
          width={width}
          shown={i === index}
          fit={fit ? (known ? 'over' : 'first') : undefined}
          onTall={fit ? (h) => measured(i, h) : undefined}
        >
          {render(i)}
        </Page>
      ))}
    </Animated.View>
  );
  return swipe ? <GestureDetector gesture={pan}>{body}</GestureDetector> : body;
}

function Page({
  i,
  at,
  width,
  shown,
  fit,
  onTall,
  children,
}: {
  i: number;
  at: SharedValue<number>;
  width: number;
  shown: boolean;
  /** As tall as it is: the first page in its own room, then all of them over one another. */
  fit?: 'first' | 'over';
  onTall?: (height: number) => void;
  children: ReactNode;
}) {
  const place = useAnimatedStyle(() => ({ transform: [{ translateX: (i - at.get()) * width }] }));
  return (
    <Animated.View
      style={[!fit ? StyleSheet.absoluteFill : fit === 'over' || !shown ? styles.over : null, place]}
      onLayout={onTall ? (e) => onTall(e.nativeEvent.layout.height) : undefined}
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, overflow: 'hidden' },
  // Reaches the screen's edges from inside a page's margins; each page brings the margins back.
  fit: { marginHorizontal: -GUTTER, overflow: 'hidden' },
  over: { position: 'absolute', top: 0, left: 0, right: 0 },
});

/**
 * For a page with sideways pages on it: only a touch from the screen's left edge goes back
 * (iOS 26 would otherwise take a swipe from anywhere).
 */
export const BACK_FROM_EDGE = { gestureResponseDistance: { end: BACK_EDGE } } as const;
