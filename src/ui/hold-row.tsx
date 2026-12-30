import { useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { haptic } from './haptics';
import { RM } from './motion';
import { Press } from './press';
import { colors } from './theme';

/** A tap is over before the row starts to fill. */
const WAIT = 130;
const FILL = 520;

/**
 * A row that is held to mark it done: it fills from the left while the finger is down, as Today's
 * circles do, and what it is held for happens the moment it is full. Let go early, it drains and
 * nothing changes. A done row shows the same in a quiet colour, and holding takes the mark off.
 */
export function HoldRow({
  done,
  onHeld,
  onPress,
  label,
  tapHint,
  containerStyle,
  style,
  children,
}: {
  done: boolean;
  /** Left out: the row cannot be held (a month still to come). */
  onHeld?: () => void;
  onPress?: () => void;
  label: string;
  /** What a tap does, for VoiceOver. */
  tapHint?: string;
  containerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const fill = useSharedValue(0);
  const seen = useSharedValue(1);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fired = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);

  const start = () => {
    if (!onHeld) return;
    fired.current = false;
    seen.set(1);
    fill.set(withDelay(WAIT, withTiming(1, { duration: FILL, easing: Easing.linear, reduceMotion: RM })));
    timer.current = setTimeout(() => {
      fired.current = true;
      if (done) haptic.commit();
      else haptic.success();
      onHeld();
      // Full: the colour goes into the paper as the mark comes down.
      seen.set(
        withTiming(0, { duration: 260 }, (finished) => {
          'worklet';
          if (finished) fill.set(0);
        }),
      );
    }, WAIT + FILL);
  };
  const release = () => {
    clearTimeout(timer.current);
    if (!fired.current) fill.set(withTiming(0, { duration: 180, easing: Easing.out(Easing.quad), reduceMotion: RM }));
  };
  const wash = useAnimatedStyle(() => ({
    opacity: seen.get(),
    transform: [{ translateX: `${(fill.get() - 1) * 100}%` }],
  }));
  const action = done ? 'Mark not done' : 'Mark done';
  return (
    <Press
      feedback="highlight"
      onPressIn={start}
      onPressOut={release}
      onPress={() => {
        if (!fired.current) onPress?.();
      }}
      containerStyle={containerStyle}
      style={style}
      accessibilityLabel={label}
      accessibilityHint={
        [onHeld ? `Hold to ${done ? 'mark not done' : 'mark done'}` : '', tapHint].filter(Boolean).join('. ') ||
        undefined
      }
      accessibilityActions={onHeld ? [{ name: 'longpress', label: action }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && onHeld?.()}
    >
      <View style={styles.clip} pointerEvents="none">
        <Animated.View style={[styles.wash, { backgroundColor: done ? colors.track : colors.accentSoft }, wash]} />
      </View>
      {children}
    </Press>
  );
}

const styles = StyleSheet.create({
  clip: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  wash: { ...StyleSheet.absoluteFill },
});
