import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { space } from '@/ui/theme';

/**
 * A section of Today, on the paper: no card. Sections are told apart by their titles and the
 * space between them, as in an editorial page.
 */
export function TodayCard({
  children,
  flush,
  style,
}: {
  children: ReactNode;
  /** Rows that bring their own padding (the commitments) reach out so their text lines up. */
  flush?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[flush ? styles.flush : undefined, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  flush: { marginHorizontal: -space.l },
});
