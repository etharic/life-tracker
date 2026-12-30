import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { haptic } from './haptics';
import { appleSpring, EASE_OUT, RM } from './motion';

/** Given by the page (Screen): brings a part of it into sight. */
export const Reveal = createContext<(view: ViewInstance | null) => void>(() => undefined);

/** What a page still needs before its button works. */
export interface Missing {
  /** Why the button is grey ("Pick a goal first"), or null when it works. */
  reason: string | null;
  /** The reason, once the grey button has been tapped and until the part is filled in. */
  line: string | null;
  /** Says it: the line, a light buzz, and a nudge for the missing part. */
  tell: () => void;
  /** How many times it was said. */
  told: number;
}

export const NOTHING_MISSING: Missing = { reason: null, line: null, tell: () => undefined, told: 0 };

export function useMissing(reason: string | null): Missing {
  const [said, setSaid] = useState<{ reason: string | null; times: number }>({ reason: null, times: 0 });
  return {
    reason,
    line: reason && said.reason === reason ? reason : null,
    told: said.times,
    tell: () => {
      if (!reason) return;
      haptic.warn();
      AccessibilityInfo.announceForAccessibility(reason);
      setSaid((s) => ({ reason, times: s.times + 1 }));
    },
  };
}

const BACK = appleSpring(0.35, 0.25);

/**
 * The part of the page a grey button is waiting for: brought into sight and given one small
 * sideways nudge when that button is tapped. `when` names the reason it belongs to, on a page that
 * can lack more than one thing.
 */
export function MissingPart({
  of,
  when,
  style,
  children,
}: {
  of: Missing;
  when?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const bring = useContext(Reveal);
  const x = useSharedValue(0);
  const view = useRef<ViewInstance>(null);
  const mine = !when || when === of.reason;
  const last = useRef(of.told);
  useEffect(() => {
    if (of.told === last.current) return;
    last.current = of.told;
    if (!mine) return;
    bring(view.current);
    x.set(withSequence(withTiming(9, { duration: 80, easing: EASE_OUT, reduceMotion: RM }), withSpring(0, BACK)));
  }, [of.told, mine, bring, x]);
  const nudge = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <Animated.View ref={view} collapsable={false} style={[style, nudge]}>
      {children}
    </Animated.View>
  );
}
