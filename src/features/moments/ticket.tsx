import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Line, Path } from 'react-native-svg';

import { appleSpring } from '@/ui/motion';
import { usePalette } from '@/ui/theme';

import { ticketBody, ticketStub } from './paper';

export const STUB = 58;
const NOTCH = 7;
const JOIN = appleSpring(0.45, 0.1);

/** Tickets joined again by Undo: their stub comes back from the side when the row appears. */
const joining = new Set<string>();
export function joinAgain(id: string): void {
  joining.add(id);
}

/**
 * A bucket list item as a ticket: the item on its body, and a stub behind a dotted line. `pull` is
 * how far the stub has been pulled off to the right; it turns a little as paper does. A finished
 * one is only the body, with its torn edge.
 */
export function Ticket({
  id,
  torn,
  pull,
  children,
}: {
  id: string;
  torn: boolean;
  pull: SharedValue<number>;
  children: ReactNode;
}) {
  const p = usePalette();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const back = useSharedValue(joining.has(id) ? 1 : 0);
  useEffect(() => {
    if (!joining.delete(id)) return;
    back.set(withSpring(0, JOIN));
  }, [id, back]);
  const { w, h } = size;
  const body = w - STUB;
  const stub = useAnimatedStyle(() => {
    const x = Math.max(0, pull.get()) + back.get() * 120;
    return {
      // Let go of at the top first: it turns about its lower corner, then follows.
      transform: [{ translateX: x }, { rotate: `${interpolate(x, [0, 30, 300], [0, 5, 26], 'clamp')}deg` }],
      opacity: 1 - back.get(),
    };
  });
  // Until the stub moves the two halves are one piece: the dotted line. Then both show what is torn.
  const whole = useAnimatedStyle(() => ({ opacity: pull.get() > 1.5 ? 0 : 1 }));
  const parted = useAnimatedStyle(() => ({ opacity: pull.get() > 1.5 ? 1 : 0 }));
  return (
    <View
      style={styles.ticket}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {w ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Animated.View style={[StyleSheet.absoluteFill, torn ? null : whole]}>
            <Svg width={w} height={h}>
              <Path d={ticketBody(body, h, NOTCH, torn)} fill={p.surface} stroke={p.hairline} strokeWidth={1} />
            </Svg>
          </Animated.View>
          {torn ? null : (
            <Animated.View style={[StyleSheet.absoluteFill, parted]}>
              <Svg width={w} height={h}>
                <Path d={ticketBody(body, h, NOTCH, true)} fill={p.surface} stroke={p.hairline} strokeWidth={1} />
              </Svg>
            </Animated.View>
          )}
          {torn ? null : (
            <Animated.View style={[styles.stub, { left: body, transformOrigin: [0, h, 0] }, stub]}>
              <Svg width={STUB} height={h}>
                <Path d={ticketStub(STUB, h, NOTCH)} fill={p.accentSoft} stroke={p.hairline} strokeWidth={1} />
                <Line
                  x1={0}
                  y1={NOTCH + 4}
                  x2={0}
                  y2={h - NOTCH - 3}
                  stroke={p.accent}
                  strokeOpacity={0.6}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeDasharray="0.1 5"
                />
                {/* ADMIT ONE, without a word: the small bars tickets carry. */}
                {[0, 1, 2, 3, 4].map((i) => (
                  <Line
                    key={i}
                    x1={20 + i * 5}
                    x2={20 + i * 5}
                    y1={h / 2 - 11}
                    y2={h / 2 + 11}
                    stroke={p.accent}
                    strokeOpacity={0.55}
                    strokeWidth={[2, 1, 3, 1, 2][i]}
                  />
                ))}
              </Svg>
            </Animated.View>
          )}
        </View>
      ) : null}
      <View style={styles.inside}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  ticket: { minHeight: 68, justifyContent: 'center' },
  stub: { position: 'absolute', top: 0, bottom: 0, width: STUB },
  inside: { marginRight: STUB },
});
