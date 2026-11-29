import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, space } from '@/ui/theme';

/**
 * Today is a column of cards, each with its title inside it (as the summary cards of Health and
 * Fitness are): the same surface, the one radius, a hairline edge, one padding.
 */
export function TodayCard({
  children,
  flush,
  style,
}: {
  children: ReactNode;
  /** Rows that bring their own padding (the commitments) reach the card's edges. */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.card, flush ? styles.flush : styles.padded, style]}>{children}</View>;
}

export const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.section,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  padded: { padding: space.l },
  flush: { paddingTop: space.l },
});
