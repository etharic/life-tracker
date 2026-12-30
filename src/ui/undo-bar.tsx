import { useEffect } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, { FadeOutDown, withTiming, type EntryAnimationsValues } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { takeBack, useUndo } from '../state/undo';
import { haptic } from './haptics';
import { EASE_OUT, RM } from './motion';
import { Press } from './press';
import { T } from './text';
import { colors, GUTTER, radius, space, TARGET } from './theme';

function rise(values: EntryAnimationsValues) {
  'worklet';
  void values;
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 14 }] },
    animations: {
      opacity: withTiming(1, { duration: 200, easing: EASE_OUT }),
      transform: [{ translateY: withTiming(0, { duration: 260, easing: EASE_OUT, reduceMotion: RM }) }],
    },
  };
}
const sink = FadeOutDown.duration(160).reduceMotion(RM);

/**
 * “Deleted. Undo”, for a few seconds at the foot of whichever page is in front. Every page holds
 * one, since a sheet covers the page below it. `above` puts it on top of a page's own footer.
 */
export function UndoBar({ above, lift = 0 }: { above?: boolean; lift?: number }) {
  const offer = useUndo((s) => s.offer);
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="box-none"
      style={[styles.place, above ? styles.above : { bottom: insets.bottom + space.m + lift }]}
    >
      {offer ? <Offered key={offer.id} text={offer.text} /> : null}
    </View>
  );
}

function Offered({ text }: { text: string }) {
  useEffect(() => AccessibilityInfo.announceForAccessibility(`${text}. Undo is at the bottom of the page.`), [text]);
  return (
    <Animated.View entering={rise} exiting={sink} style={styles.bar}>
      <T variant="subhead" numberOfLines={1} style={styles.text}>
        {text}
      </T>
      <Press
        onPress={() => {
          haptic.select();
          takeBack();
        }}
        hitSlop={10}
        accessibilityLabel={`Undo: ${text}`}
        style={styles.undo}
      >
        <T variant="subhead" weight="600" tone="accent" chrome>
          Undo
        </T>
      </Press>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: GUTTER, right: GUTTER, alignItems: 'center', zIndex: 20 },
  above: { bottom: '100%', marginBottom: space.s },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '100%',
    minHeight: TARGET,
    paddingLeft: space.l,
    paddingRight: space.s,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    // It floats, so it has a shadow: a small one, as it is small.
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  text: { flexShrink: 1 },
  undo: { minHeight: TARGET, justifyContent: 'center', paddingHorizontal: space.m },
});
