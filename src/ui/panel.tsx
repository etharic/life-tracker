import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, Modal, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { landing, rubber } from './gesture-math';
import { useKeyboardRoom } from './keyboard';
import { appleSpring } from './motion';
import { colors, radius, space } from './theme';

const RISE = appleSpring(0.36);
/** How far back the page behind moves, and its corners while it is there. */
const BACK = 0.05;
/** Pulled this far down (or thrown as far), it goes. */
const ENOUGH = 80;

/** The page under a panel: it moves back a little as the panel rises, and returns with it. */
export function Behind({ at, children }: { at: SharedValue<number>; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const v = Math.max(0, Math.min(1, at.get()));
    return { transform: [{ scale: 1 - BACK * v }], borderRadius: 28 * v };
  });
  return <Animated.View style={[styles.behind, style]}>{children}</Animated.View>;
}

/**
 * A panel that needs an answer. It rises from the bottom edge over the keyboard; the page behind
 * dims and moves back a little. Dragged down (or a tap beside it) it goes back the way it came,
 * and the page returns with it, exactly as far as the finger has pulled. `at`: 0 shut, 1 open.
 */
export function Panel({
  open,
  at,
  onClose,
  children,
}: {
  open: boolean;
  at: SharedValue<number>;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [here, setHere] = useState(open);
  if (open && !here) setHere(true);
  const tall = useSharedValue(260);
  const from = useSharedValue(1);
  const room = useKeyboardRoom(insets.bottom + space.s);

  useEffect(() => {
    if (!open) Keyboard.dismiss();
    at.set(
      withSpring(open ? 1 : 0, RISE, (finished) => {
        if (finished && !open) scheduleOnRN(setHere, false);
      }),
    );
  }, [open, at]);

  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    failOffsetX: [-24, 24],
    maxPointers: 1,
    onBegin: () => {
      'worklet';
      cancelAnimation(at);
      from.set(at.get());
    },
    onUpdate: (e) => {
      'worklet';
      const v = from.get() - e.translationY / tall.get();
      at.set(v > 1 ? 1 + rubber(v - 1, 0.3) : v);
    },
    onDeactivate: (e) => {
      'worklet';
      const v = -e.velocityY / tall.get();
      // Measured by what is in sight: with the keyboard up, half of the whole would be further than a finger can go.
      const stay = (1 - landing(at.get(), v)) * tall.get() < Math.min(tall.get() / 2, ENOUGH);
      at.set(withSpring(stay ? 1 : 0, { ...RISE, velocity: v }));
      if (!stay) scheduleOnRN(onClose);
    },
    onFinalize: () => {
      'worklet';
      // Only touched: it goes on opening.
      if (at.get() === from.get() && from.get() !== 1) at.set(withSpring(1, RISE));
    },
  });
  const dim = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, at.get())) }));
  const drag = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - at.get()) * tall.get() }],
  }));

  if (!here) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dim]} />
        <Pressable style={styles.fill} onPress={onClose} accessibilityLabel="Close" />
        <GestureDetector gesture={pan}>
          <Animated.View
            style={[styles.panel, drag]}
            onLayout={(e) => tall.set(e.nativeEvent.layout.height + space.m)}
            accessibilityViewIsModal
          >
            <View style={styles.handle} />
            {children}
            <Animated.View style={room} />
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  behind: { flex: 1, overflow: 'hidden' },
  dim: { backgroundColor: 'rgba(0,0,0,0.32)' },
  panel: {
    paddingHorizontal: space.l,
    paddingTop: space.s,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.section * 2,
    borderTopRightRadius: radius.section * 2,
    borderCurve: 'continuous',
    // The largest thing that floats, so the largest and softest shadow.
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: -6 },
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.track,
    marginBottom: space.s,
  },
});
