import {
  Easing,
  FadeOut,
  LinearTransition,
  cubicBezier,
  ReduceMotion,
  withSpring,
  withTiming,
  type CSSTransitionProperties,
  type EntryAnimationsValues,
} from 'react-native-reanimated';

/**
 * Shared motion vocabulary. Springs for anything a finger caused, short fades for content
 * arriving and leaving. Every animation follows the system Reduce Motion setting.
 */
export const RM = ReduceMotion.System;
/** Opacity is kept under Reduce Motion: a fade explains a change without moving anything. */
const FADE_RM = ReduceMotion.Never;

/**
 * Colour changes on selection (a chip, a pill, a box): short and gentle, never instant.
 * Only with plain colour strings (usePalette), never the self-switching `colors`.
 */
export const colorEase: CSSTransitionProperties = {
  transitionProperty: ['backgroundColor', 'borderColor'],
  transitionDuration: '160ms',
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
};

/** Strong ease-out: moves at once, settles gently. For anything entering or answering a touch. */
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * Springs as Apple describes them (SwiftUI's duration and bounce): how long it takes to settle,
 * and how far past its mark it goes. Bounce 0 is critically damped: it arrives fast and stops
 * dead, with no wobble, as in Things and Apple's own apps (SwiftUI's default `.smooth`).
 */
export function appleSpring(duration: number, bounce = 0) {
  const k = (2 * Math.PI) / duration;
  return { mass: 1, stiffness: k * k, damping: 2 * k * (1 - bounce), reduceMotion: RM } as const;
}

/**
 * Ticks and selections, many times a day: quick and still, no overshoot (`.snappy` timing,
 * `.smooth` shape). Answered, never bouncy.
 */
export const POP = appleSpring(0.3);
/** Things moving into place: a little calmer, still no overshoot. */
export const SETTLE = appleSpring(0.42);
/**
 * The rare celebration (the streak's flame, the Done stamp): the one place a trace of bounce is
 * kept, at Apple's `.snappy` amount (0.15), so a moment that happens once feels alive.
 */
export const CELEBRATE = appleSpring(0.45, 0.15);

/** A row arriving: fades in while rising 8 pt (not from far away). */
export function enterRow(values: EntryAnimationsValues) {
  'worklet';
  void values;
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 8 }] },
    animations: {
      opacity: withTiming(1, { duration: 220, easing: EASE_OUT, reduceMotion: FADE_RM }),
      transform: [{ translateY: withTiming(0, { duration: 260, easing: EASE_OUT, reduceMotion: RM }) }],
    },
  };
}

/** Content appearing in place: a short ease-out fade. */
export function enterSoft(values: EntryAnimationsValues) {
  'worklet';
  void values;
  return {
    initialValues: { opacity: 0 },
    animations: { opacity: withTiming(1, { duration: 200, easing: EASE_OUT, reduceMotion: FADE_RM }) },
  };
}

/**
 * Something new popping into place (a photo, an achievement): from 92 % and transparent,
 * never from nothing.
 */
export function enterPop(values: EntryAnimationsValues) {
  'worklet';
  void values;
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.92 }] },
    animations: {
      opacity: withTiming(1, { duration: 180, easing: EASE_OUT, reduceMotion: FADE_RM }),
      transform: [{ scale: withSpring(1, POP) }],
    },
  };
}

/** Leaving is quicker than arriving. */
export const exitSoft = FadeOut.duration(150).easing(EASE_OUT).reduceMotion(FADE_RM);
/** Neighbours move aside smoothly when a row appears or leaves. */
export const layoutMove = LinearTransition.springify()
  .mass(1)
  .stiffness(SETTLE.stiffness)
  .damping(SETTLE.damping)
  .reduceMotion(RM);
