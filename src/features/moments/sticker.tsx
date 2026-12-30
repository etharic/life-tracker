import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { achievementSentence } from '@/domain/achievements';
import type { Achievement } from '@/domain/types';
import { CATEGORY_ICON } from '@/features/day/today-board';
import { landing } from '@/ui/gesture-math';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { appleSpring } from '@/ui/motion';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

const SIZE = 118;
const PEEL = appleSpring(0.45);
const FLY = appleSpring(0.6);

/** The sticker itself: a die-cut badge with its white rim, in ember for goals and sage for hobbies. */
export function StickerFace({ a, size = SIZE }: { a: Achievement; size?: number }) {
  const tint = a.kind === 'priority' ? colors.accent : colors.hobby;
  const rim = Math.round(size * 0.055);
  const big = a.kind === 'hours';
  return (
    <View style={[styles.rim, { width: size, height: size, borderRadius: size / 2, padding: rim }]}>
      <View style={[styles.face, { borderRadius: size / 2, backgroundColor: tint }]}>
        <View style={[styles.ring, { borderRadius: size / 2, margin: rim }]} />
        <Icon name={CATEGORY_ICON[a.category]} size={size * (big ? 0.24 : 0.34)} color="#FFFFFF" weight="semibold" />
        {big ? (
          <T variant="headline" chrome style={[styles.hours, { fontSize: size * 0.17, lineHeight: size * 0.2 }]}>
            {`${a.hours} h`}
          </T>
        ) : (
          <View style={styles.stars}>
            {[0, 1, 2].map((i) => (
              <Icon key={i} name="star.fill" size={size * 0.09} color="#FFFFFF" />
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * A new achievement on its backing. Pulled up (or tapped), the sticker peels from its lower edge:
 * what has come off folds over along a straight line and shows its white back, and the paper it
 * lay on stays with its outline. Past the middle it comes free and goes off to the Achievements
 * page. Left alone, it is added there all the same.
 */
export function PeelSticker({ a, onPeeled }: { a: Achievement; onPeeled?: () => void }) {
  const reduced = useReducedMotion();
  // How much has come off, 0 to 1, and then how far it has flown.
  const off = useSharedValue(0);
  const fly = useSharedValue(0);
  const from = useSharedValue(0);
  const free = useSharedValue(false);
  const [done, setDone] = useState(false);
  useEffect(() => haptic.success(), []);
  const finished = () => {
    haptic.success();
    setDone(true);
    onPeeled?.();
  };
  const release = (velocity = 0) => {
    'worklet';
    if (free.get()) return;
    free.set(true);
    scheduleOnRN(haptic.commit);
    // In the hand it springs flat again, and goes up and away.
    off.set(withDelay(60, withSpring(0, PEEL)));
    fly.set(
      withDelay(
        40,
        withSpring(1, { ...FLY, velocity: Math.max(0, velocity / 400) }, (f) => f && scheduleOnRN(finished)),
      ),
    );
  };
  const pan = usePanGesture({
    enabled: !done,
    activeOffsetY: [-8, 1000],
    failOffsetX: [-30, 30],
    onBegin: () => {
      'worklet';
      from.set(off.get());
    },
    onUpdate: (e) => {
      'worklet';
      if (free.get()) return;
      // Folded in half, the edge has moved twice as far as the fold.
      off.set(Math.max(0, Math.min(0.92, from.get() - e.translationY / (2 * SIZE))));
    },
    onDeactivate: (e) => {
      'worklet';
      if (free.get()) return;
      if (landing(off.get(), -e.velocityY / (2 * SIZE)) > 0.5) release(-e.velocityY);
      else off.set(withSpring(0, PEEL));
    },
  });
  const tap = useTapGesture({
    enabled: !done,
    onDeactivate: () => {
      'worklet';
      if (free.get()) return;
      if (reduced) {
        free.set(true);
        fly.set(withTiming(1, { duration: 250 }, (f) => f && scheduleOnRN(finished)));
        return;
      }
      off.set(
        withTiming(0.62, { duration: 420 }, (f) => {
          'worklet';
          if (f) release();
        }),
      );
    },
  });
  const gesture = useSimultaneousGestures(pan, tap);

  const group = useAnimatedStyle(() => {
    const v = fly.get();
    return reduced
      ? { opacity: 1 - v }
      : {
          opacity: interpolate(v, [0, 0.75, 1], [1, 1, 0], 'clamp'),
          transform: [
            { translateY: -420 * v * v - 26 * Math.min(1, v * 4) },
            { rotate: `${-14 * v}deg` },
            { scale: 1 + 0.12 * Math.min(1, v * 4) - 0.35 * v * v },
          ],
        };
  });
  // Everything above the fold; moving the frame and its inside against each other cuts without any drawing.
  const frame = useAnimatedStyle(() => ({ transform: [{ translateY: -off.get() * SIZE }] }));
  const inside = useAnimatedStyle(() => ({ transform: [{ translateY: off.get() * SIZE }] }));
  // The back: the same circle, mirrored about the fold.
  const back = useAnimatedStyle(() => ({
    opacity: off.get() > 0.001 ? 1 : 0,
    transform: [{ translateY: SIZE * (1 - 2 * off.get()) }],
  }));
  const shade = useAnimatedStyle(() => ({ opacity: Math.min(1, off.get() * 6) }));

  return (
    <View
      style={styles.item}
      accessible
      accessibilityLabel={`New achievement: ${a.text}, ${achievementSentence(a)}`}
      accessibilityActions={done ? undefined : [{ name: 'activate', label: 'Peel it off' }]}
      onAccessibilityAction={() => release()}
    >
      <View style={styles.backing}>
        <View style={styles.outline} />
        {done ? (
          <Icon name="checkmark" size={20} color={colors.ink3} weight="semibold" />
        ) : (
          <GestureDetector gesture={gesture}>
            <Animated.View style={[styles.sticker, group]}>
              <Animated.View style={[styles.cut, frame]}>
                <Animated.View style={[styles.sticker, inside]}>
                  <StickerFace a={a} />
                  <Animated.View style={[styles.flap, back]}>
                    {/* Darkest at the fold, where the paper turns away from the light. */}
                    <Animated.View style={[styles.fold, shade]} />
                  </Animated.View>
                </Animated.View>
              </Animated.View>
            </Animated.View>
          </GestureDetector>
        )}
      </View>
      <View style={styles.text}>
        <T variant="headline" center>
          {a.text}
        </T>
        <T variant="subhead" tone="ink2" center>
          {achievementSentence(a)}
        </T>
        <T variant="footnote" tone="ink2" center>
          {done ? 'On your Achievements page' : 'Swipe up to peel it off'}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rim: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  face: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  ring: { ...StyleSheet.absoluteFill, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.45)' },
  hours: { color: '#FFFFFF' },
  stars: { flexDirection: 'row', gap: 3 },
  item: { alignItems: 'center', gap: space.m },
  // Waxed paper: a little cooler and shinier than the page.
  backing: {
    width: SIZE + 56,
    height: SIZE + 48,
    borderRadius: 14,
    borderCurve: 'continuous',
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outline: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 1,
    borderColor: colors.boxBorder,
    borderStyle: 'dashed',
  },
  sticker: { width: SIZE, height: SIZE },
  cut: { width: SIZE, height: SIZE, overflow: 'hidden' },
  flap: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    overflow: 'hidden',
    backgroundColor: '#F6F1E8',
  },
  fold: {
    ...StyleSheet.absoluteFill,
    backgroundImage:
      'linear-gradient(to top, rgba(60,40,20,0.02) 0%, rgba(60,40,20,0.10) 60%, rgba(60,40,20,0.30) 100%)',
  },
  text: { gap: 2, alignItems: 'center' },
});
