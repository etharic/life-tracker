import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type ColorValue } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useBoxed } from './boxed';
import { rubber } from './gesture-math';
import { haptic } from './haptics';
import { appleSpring } from './motion';
import { Icon } from './icon';
import { T } from './text';
import { colors, radius, space } from './theme';

/** How far a row travels before letting go counts. */
const THRESHOLD = 84;
/** A quick flick counts too, even short of the mark (points per second, and a little travel). */
const FLICK_SPEED = 650;
const FLICK_MIN = 36;
/** Past the mark the row follows with this much friction. */
const DRAG = 0.35;

/** Where the row lies for a finger that has pulled this far. */
function shown(t: number, canRight: boolean, canLeft: boolean): number {
  'worklet';
  if ((t > 0 && !canRight) || (t < 0 && !canLeft)) return rubber(t, 40);
  const a = Math.abs(t);
  return a <= THRESHOLD ? t : Math.sign(t) * (THRESHOLD + (a - THRESHOLD) * DRAG);
}

/** The other way round: how far a finger would have pulled a row that lies here. */
function pulled(x: number): number {
  'worklet';
  const a = Math.abs(x);
  return a <= THRESHOLD ? x : Math.sign(x) * (THRESHOLD + (a - THRESHOLD) / DRAG);
}

function decide(t: number, v: number): 1 | -1 | 0 {
  'worklet';
  // Pushed back at the last moment: a change of mind.
  if ((t > THRESHOLD && v > -FLICK_SPEED) || (t > FLICK_MIN && v > FLICK_SPEED)) return 1;
  if ((t < -THRESHOLD && v < FLICK_SPEED) || (t < -FLICK_MIN && v < -FLICK_SPEED)) return -1;
  return 0;
}
const SETTLE = appleSpring(0.36);
const LEAVE = appleSpring(0.3);

export interface SwipeAction {
  label: string;
  icon: Parameters<typeof Icon>[0]['name'];
  color: ColorValue;
  /** The row goes on out of the page that way (it is removed), instead of returning to its place. */
  leaves?: boolean;
}

/** Swipe left to take something away: the same words, sign and colour everywhere. */
export const removeAction = (label = 'Delete'): SwipeAction => ({
  label,
  icon: label === 'Clear' ? 'checkmark' : 'trash',
  color: colors.badStrong,
  leaves: true,
});

/**
 * A list row that can be swiped, as in a music app's queue: drag right for `right`, left for
 * `left`. Past the threshold the action's colour fills in and a tick is felt; letting go there
 * triggers it. The row goes home (or out, when it is removed) at the finger's own speed, and can
 * be caught on its way. Vertical scrolling wins over small sideways moves.
 */
export function SwipeRow({
  children,
  right,
  left,
  onSwipe,
  onSwipeStart,
  onPaper,
  round,
  enabled = true,
  tears,
}: {
  children: ReactNode;
  /** Revealed when dragging to the right. */
  right?: SwipeAction;
  /** Revealed when dragging to the left. */
  left?: SwipeAction;
  onSwipe: (direction: 'right' | 'left') => void;
  /** Called as soon as a swipe takes over (to ignore the tap that ends it). */
  onSwipeStart?: () => void;
  /** On the page rather than in a card: the row takes the paper colour. */
  onPaper?: boolean;
  /** A card of its own: the strip under it has the card's corners. */
  round?: boolean;
  enabled?: boolean;
  /**
   * To the right the row stays where it is and only this value follows: a ticket's stub that is torn off (the
   * row draws it). The swipe counts once the stub is away.
   */
  tears?: SharedValue<number>;
}) {
  const inBox = useBoxed();
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  const armed = useSharedValue(0);
  const gone = useSharedValue(false);
  const moved = useSharedValue(false);
  const canRight = !!right;
  const canLeft = !!left;
  const outRight = !!right?.leaves;
  const outLeft = !!left?.leaves;

  const pan = usePanGesture({
    enabled: enabled && (canRight || canLeft),
    activeOffsetX: [-14, 14],
    failOffsetY: [-10, 10],
    // A second finger mid-swipe would make the row jump.
    maxPointers: 1,
    onBegin: () => {
      'worklet';
      if (gone.get()) return;
      // Caught while it was still returning: it stays under the finger.
      if (x.get() !== 0) cancelAnimation(x);
      moved.set(false);
      start.set(pulled(x.get()));
    },
    onActivate: () => {
      'worklet';
      if (onSwipeStart) scheduleOnRN(onSwipeStart);
    },
    onUpdate: (e) => {
      'worklet';
      if (gone.get()) return;
      const t = start.get() + e.translationX;
      x.set(shown(t, canRight, canLeft));
      const now = t > THRESHOLD && canRight ? 1 : t < -THRESHOLD && canLeft ? -1 : 0;
      if (now !== armed.get()) {
        armed.set(now);
        if (now !== 0) scheduleOnRN(haptic.select);
      }
    },
    onDeactivate: (e) => {
      'worklet';
      if (gone.get()) return;
      moved.set(true);
      armed.set(0);
      const t = start.get() + e.translationX;
      const d = e.canceled ? 0 : decide(t, e.velocityX);
      if ((d === 1 && outRight) || (d === -1 && outLeft)) {
        gone.set(true);
        x.set(withSpring(d * width, { ...LEAVE, velocity: e.velocityX, overshootClamping: true }));
        scheduleOnRN(onSwipe, d === 1 ? 'right' : 'left');
        return;
      }
      if (d === 1 && tears) {
        gone.set(true);
        x.set(
          withSpring(width * 0.9, { ...LEAVE, velocity: Math.max(400, e.velocityX), overshootClamping: true }, () => {
            gone.set(false);
            scheduleOnRN(onSwipe, 'right');
          }),
        );
        return;
      }
      if (d === 1 && canRight) scheduleOnRN(onSwipe, 'right');
      else if (d === -1 && canLeft) scheduleOnRN(onSwipe, 'left');
      if (x.get() !== 0)
        x.set(withSpring(0, { ...SETTLE, velocity: Math.abs(t) > THRESHOLD ? e.velocityX * DRAG : e.velocityX }));
    },
    // Touched on its way back and let go without a swipe: it goes on.
    onFinalize: () => {
      'worklet';
      if (!moved.get() && !gone.get() && x.get() !== 0) x.set(withSpring(0, SETTLE));
    },
  });

  useDerivedValue(() => tears?.set(Math.max(0, x.get())));
  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tears ? Math.min(0, x.get()) : x.get() }],
  }));
  const rightStyle = useAnimatedStyle(() => {
    const v = x.get();
    return {
      // Only the strip the row has uncovered: the row itself is see-through, on the room behind it.
      width: Math.max(0, v),
      opacity: interpolate(v, [0, THRESHOLD * 0.4, THRESHOLD], [0, 0.55, 1], Extrapolation.CLAMP),
    };
  });
  const leftStyle = useAnimatedStyle(() => {
    const v = -x.get();
    return {
      width: Math.max(0, v),
      opacity: interpolate(v, [0, THRESHOLD * 0.4, THRESHOLD], [0, 0.55, 1], Extrapolation.CLAMP),
    };
  });
  // The sign and its word grow a little as the mark is reached.
  const sign = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(Math.abs(x.get()), [THRESHOLD * 0.6, THRESHOLD], [0.85, 1], Extrapolation.CLAMP) },
    ],
  }));

  return (
    <View style={[!tears && styles.wrap, round && styles.round]}>
      {right && !tears ? (
        <Animated.View style={[styles.under, styles.underRight, { backgroundColor: right.color }, rightStyle]}>
          <Animated.View style={[styles.sign, sign]}>
            <Icon name={right.icon} size={18} color={colors.onAccent} weight="bold" />
            <T variant="subhead" weight="600" style={styles.underText} chrome numberOfLines={1}>
              {right.label}
            </T>
          </Animated.View>
        </Animated.View>
      ) : null}
      {left ? (
        <Animated.View style={[styles.under, styles.underLeft, { backgroundColor: left.color }, leftStyle]}>
          <Animated.View style={[styles.sign, sign]}>
            <T variant="subhead" weight="600" style={styles.underText} chrome numberOfLines={1}>
              {left.label}
            </T>
            <Icon name={left.icon} size={18} color={colors.onAccent} weight="bold" />
          </Animated.View>
        </Animated.View>
      ) : null}
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.row, inBox && !onPaper && styles.rowCard, onPaper && styles.rowPaper, rowStyle]}>
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  round: { borderRadius: radius.section, borderCurve: 'continuous' },
  // See-through, on the room behind; the actions show only in the strip a swipe uncovers.
  row: {},
  rowPaper: {},
  // Inside a boxed page's card, the card's own white.
  rowCard: { backgroundColor: colors.surface },
  under: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    overflow: 'hidden',
    alignItems: 'center',
    paddingHorizontal: space.l,
  },
  sign: { flexDirection: 'row', alignItems: 'center', gap: space.s, flexShrink: 0 },
  underRight: { left: 0, justifyContent: 'flex-start' },
  underLeft: { right: 0, justifyContent: 'flex-end' },
  underText: { color: colors.onAccent },
});
