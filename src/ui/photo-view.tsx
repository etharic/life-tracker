import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { landing } from './gesture-math';
import { appleSpring } from './motion';

const OPEN = appleSpring(0.36);
const BACK = appleSpring(0.34);

export interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A small picture grown to the whole screen, from its own place and back into it. The picture
 * keeps its proportions the whole way: what the small one leaves out comes into view as it grows.
 * Dragged down or up it follows the finger, shrinking a little, and goes home if let go far or
 * fast enough. Two fingers look closer for as long as they are down.
 */
export function PhotoView({
  from,
  round,
  uri,
  small,
  ratio,
  onClosed,
}: {
  /** Where the small picture is on the screen. */
  from: Place;
  round: number;
  uri: string;
  small?: string;
  /** Width over height of the whole picture. */
  ratio: number;
  onClosed: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const w = Math.min(width, height * ratio);
  const h = w / ratio;
  const at = useSharedValue(0);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const zoom = useSharedValue(1);
  const [closing, setClosing] = useState(false);
  useEffect(() => at.set(withSpring(1, OPEN)), [at]);

  const home = (velocity = 0) => {
    'worklet';
    scheduleOnRN(setClosing, true);
    x.set(withSpring(0, BACK));
    y.set(withSpring(0, { ...BACK, velocity }));
    zoom.set(withSpring(1, BACK));
    at.set(
      withSpring(0, BACK, (finished) => {
        if (finished) scheduleOnRN(onClosed);
      }),
    );
  };
  const pan = usePanGesture({
    maxPointers: 1,
    onUpdate: (e) => {
      'worklet';
      x.set(e.translationX);
      y.set(e.translationY);
    },
    onDeactivate: (e) => {
      'worklet';
      const far = Math.abs(landing(y.get(), e.velocityY));
      if (!e.canceled && far > 160) home(e.velocityY);
      else {
        x.set(withSpring(0, { ...BACK, velocity: e.velocityX }));
        y.set(withSpring(0, { ...BACK, velocity: e.velocityY }));
      }
    },
  });
  const pinch = usePinchGesture({
    onUpdate: (e) => {
      'worklet';
      zoom.set(Math.max(0.8, Math.min(5, e.scale)));
    },
    onDeactivate: () => {
      'worklet';
      zoom.set(withSpring(1, BACK));
    },
  });
  const both = useSimultaneousGestures(pan, pinch);

  const dark = useAnimatedStyle(() => ({
    opacity: Math.min(1, at.get()) * (1 - Math.min(0.6, Math.abs(y.get()) / 500)),
  }));
  const frame = useAnimatedStyle(() => {
    const v = at.get();
    const drag = 1 - Math.min(0.25, Math.abs(y.get()) / 1400);
    return {
      left: interpolate(v, [0, 1], [from.x, (width - w) / 2]),
      top: interpolate(v, [0, 1], [from.y, (height - h) / 2]),
      width: Math.max(1, interpolate(v, [0, 1], [from.width, w])),
      height: Math.max(1, interpolate(v, [0, 1], [from.height, h])),
      borderRadius: Math.max(0, interpolate(v, [0, 1], [round, 0])),
      transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: drag * zoom.get() }],
    };
  });
  return (
    <Modal transparent statusBarTranslucent animationType="none" onRequestClose={() => home()}>
      <GestureHandlerRootView style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.dark, dark]} />
        <GestureDetector gesture={both}>
          <Pressable
            style={StyleSheet.absoluteFill}
            pointerEvents={closing ? 'none' : 'auto'}
            onPress={() => home()}
            onAccessibilityEscape={() => home()}
            accessibilityRole="image"
            accessibilityLabel="Photo"
            accessibilityHint="Double tap to close"
          >
            <Animated.View style={[styles.frame, frame]}>
              <Image
                source={{ uri }}
                placeholder={small ? { uri: small } : undefined}
                placeholderContentFit="cover"
                contentFit="cover"
                style={styles.fill}
              />
            </Animated.View>
          </Pressable>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dark: { backgroundColor: '#000000' },
  frame: { position: 'absolute', overflow: 'hidden' },
});
