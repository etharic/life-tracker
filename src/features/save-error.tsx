import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { retryFailedSaves, useJournal } from '@/state/journal';
import { haptic } from '@/ui/haptics';
import { enterSoft, exitSoft } from '@/ui/motion';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, GUTTER, radius, space, TARGET } from '@/ui/theme';

/**
 * When a save fails (a full iPhone, a file error), a clay notice says so at the top of every
 * screen and stays until the save goes through: Retry writes it again. Nothing is lost silently.
 */
export function SaveErrorNotice() {
  const error = useJournal((s) => s.saveError);
  const insets = useSafeAreaInsets();
  if (!error) return null;
  return (
    <Animated.View
      entering={enterSoft}
      exiting={exitSoft}
      style={[styles.wrap, { top: insets.top + space.xs }]}
      accessibilityRole="alert"
    >
      <View style={styles.flex}>
        <T variant="subhead" weight="600" style={styles.title}>
          Not saved yet
        </T>
        <T variant="footnote" tone="ink2" numberOfLines={2}>
          {error}
        </T>
      </View>
      <Press
        onPress={() => {
          haptic.select();
          void retryFailedSaves();
        }}
        accessibilityLabel="Try saving again"
        style={styles.retry}
      >
        <T variant="subhead" weight="600" style={styles.title}>
          Retry
        </T>
      </Press>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: GUTTER,
    right: GUTTER,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    padding: space.m,
    paddingLeft: space.l,
    backgroundColor: colors.noticeSoft,
    borderRadius: radius.section,
    borderCurve: 'continuous',
  },
  flex: { flex: 1 },
  title: { color: colors.notice },
  retry: { minHeight: TARGET, justifyContent: 'center', paddingHorizontal: space.s },
});
