import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { haptic } from './haptics';
import { Icon } from './icon';
import { appleSpring, enterPop, enterRow, enterSoft, exitSoft, RM } from './motion';
import { Press } from './press';
import { T } from './text';
import { colors, radius, space } from './theme';

/** How far it is, 0 to 1, and what it is doing. */
export type Tell = (part: number | null, doing?: string) => void;
type State = { at: 'idle' | 'done' } | { at: 'working'; doing: string } | { at: 'failed'; why: string };

const MOVE = appleSpring(0.5);
const CHECK_MS = 1100;

/**
 * A button that starts slow work and tells the whole story itself: what it is doing while a wash
 * fills it as far as it is, a check for about a second, then the button again. If it fails it
 * says so in its place, with Try again.
 * `work` resolves to false when it was stopped by the person themselves (a sign-in closed): then
 * there is nothing to celebrate and nothing to report.
 */
export function WorkButton({
  title,
  working,
  failed,
  work,
  icon,
  kind = 'primary',
}: {
  title: string;
  /** What it says while at work, until the work says more. */
  working: string;
  /** What it says when it did not finish. */
  failed: string | ((e: unknown) => string);
  work: (tell: Tell) => Promise<boolean | void>;
  icon?: ComponentProps<typeof Icon>['name'];
  kind?: 'primary' | 'secondary';
}) {
  const [state, setState] = useState<State>({ at: 'idle' });
  const part = useSharedValue(0);
  const on = useRef(true);
  useEffect(() => {
    on.current = true;
    return () => void (on.current = false);
  }, []);
  useEffect(() => {
    if (state.at !== 'done') return;
    const t = setTimeout(() => setState({ at: 'idle' }), CHECK_MS);
    return () => clearTimeout(t);
  }, [state.at]);

  const run = async () => {
    if (state.at === 'working' || state.at === 'done') return;
    haptic.select();
    part.set(0);
    setState({ at: 'working', doing: working });
    try {
      const done = await work((p, doing) => {
        if (!on.current) return;
        if (p != null) part.set(withSpring(Math.max(0, Math.min(1, p)), MOVE));
        if (doing) setState({ at: 'working', doing });
      });
      if (!on.current) return;
      if (done === false) return setState({ at: 'idle' });
      haptic.success();
      AccessibilityInfo.announceForAccessibility('Done');
      setState({ at: 'done' });
    } catch (e) {
      if (!on.current) return;
      haptic.warn();
      const why = typeof failed === 'string' ? failed : failed(e);
      AccessibilityInfo.announceForAccessibility(why);
      setState({ at: 'failed', why });
    } finally {
      part.set(withTiming(0, { duration: 250, reduceMotion: RM }));
    }
  };

  const wash = useAnimatedStyle(() => ({ transform: [{ translateX: `${(part.get() - 1) * 100}%` }] }));
  const fg = kind === 'primary' ? colors.onAccent : colors.accent;
  const text = state.at === 'working' ? state.doing : state.at === 'failed' ? 'Try again' : title;
  return (
    <View>
      {state.at === 'failed' ? (
        <Animated.View entering={enterRow} exiting={exitSoft}>
          <T variant="subhead" center style={styles.why}>
            {state.why}
          </T>
        </Animated.View>
      ) : null}
      <Press
        onPress={() => void run()}
        accessibilityLabel={state.at === 'done' ? 'Done' : text}
        accessibilityState={{ busy: state.at === 'working' }}
        style={[styles.button, { backgroundColor: kind === 'primary' ? colors.accentStrong : colors.accentSoft }]}
      >
        <Animated.View pointerEvents="none" style={[styles.wash, { backgroundColor: fg }, wash]} />
        {state.at === 'done' ? (
          <Animated.View key="done" entering={enterPop}>
            <Icon name="checkmark" size={22} color={fg} weight="bold" />
          </Animated.View>
        ) : (
          <Animated.View key={state.at === 'working' ? 'working' : 'idle'} entering={enterSoft} style={styles.line}>
            {state.at === 'working' ? <ActivityIndicator color={fg} /> : null}
            {state.at === 'idle' && icon ? <Icon name={icon} size={16} color={fg} weight="semibold" /> : null}
            <T variant="headline" chrome numberOfLines={1} style={[styles.text, { color: fg }]}>
              {text}
            </T>
          </Animated.View>
        )}
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 54,
    paddingHorizontal: space.xl,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  text: { flexShrink: 1, fontVariant: ['tabular-nums'] },
  wash: { ...StyleSheet.absoluteFill, opacity: 0.18 },
  why: { paddingBottom: space.s, color: colors.notice },
});
