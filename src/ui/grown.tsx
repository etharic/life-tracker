import { useEffect, useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { appleSpring } from './motion';

const GROW = appleSpring(0.32);

/**
 * A small card that grows out of what was tapped and shrinks back into it. `x`, `y` is that point,
 * measured from the card's top left corner (it may lie outside the card). A tap halfway turns it
 * round from where it is. With Reduce Motion it only fades.
 */
export function Grown({
  open,
  x,
  y,
  style,
  touch = true,
  children,
}: {
  open: boolean;
  x: number;
  y: number;
  style?: StyleProp<ViewStyle>;
  /** Off: touches go through it (it only says something). */
  touch?: boolean;
  children: ReactNode;
}) {
  const [here, setHere] = useState(open);
  if (open && !here) setHere(true);
  const at = useSharedValue(0);
  useEffect(() => {
    if (!here) return;
    at.set(
      withSpring(open ? 1 : 0, GROW, (finished) => {
        if (finished && !open) scheduleOnRN(setHere, false);
      }),
    );
  }, [open, here, at]);
  const grow = useAnimatedStyle(() => {
    const v = at.get();
    return { opacity: Math.min(1, v * 1.8), transform: [{ scale: 0.12 + 0.88 * v }] };
  });
  if (!here) return null;
  return (
    <Animated.View
      pointerEvents={open && touch ? 'auto' : 'none'}
      accessibilityElementsHidden={!open}
      style={[style, { transformOrigin: [x, y, 0] }, grow]}
    >
      {children}
    </Animated.View>
  );
}
