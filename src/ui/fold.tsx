import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type ColorValue } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from './icon';
import { appleSpring } from './motion';
import { colors } from './theme';

const FOLD = appleSpring(0.32);

/**
 * A part of a page that folds open and shut: its height follows one spring, so what is below
 * moves along with it, and a tap halfway turns it round from where it is. What is folded away is
 * not there at all, so it costs nothing and VoiceOver does not read it.
 */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const [here, setHere] = useState(open);
  if (open && !here) setHere(true);
  const [full, setFull] = useState(0);
  // 0 shut, 1 open.
  const at = useSharedValue(open ? 1 : 0);
  useEffect(() => {
    if (open && !full) return; // waits to know how tall it is
    at.set(
      withSpring(open ? 1 : 0, FOLD, (finished) => {
        if (finished && !open) scheduleOnRN(setHere, false);
      }),
    );
  }, [open, full, at]);
  const box = useAnimatedStyle(() => ({ height: full * at.get(), opacity: Math.min(1, at.get() * 1.6) }));
  if (!here) return null;
  return (
    <Animated.View style={[styles.box, box]} pointerEvents={open ? 'auto' : 'none'}>
      <View style={styles.inside} onLayout={(e) => setFull(e.nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  );
}

/** The small arrow of a line that folds open: it turns with it. */
export function Turning({ open, color }: { open: boolean; color?: ColorValue }) {
  const at = useSharedValue(open ? 1 : 0);
  useEffect(() => at.set(withSpring(open ? 1 : 0, FOLD)), [open, at]);
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${at.get() * 90}deg` }] }));
  return (
    <Animated.View style={turn}>
      <Icon name="chevron.right" size={13} color={color ?? colors.ink3} weight="semibold" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  inside: { position: 'absolute', top: 0, left: 0, right: 0 },
});
