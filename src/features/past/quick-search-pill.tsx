import { Pressable, StyleSheet } from 'react-native';

import { useQuickSearch } from '@/state/quick-search';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

/**
 * What sits in the tab bar's accessory beside the shrunk tab circle on Look back: the glass is the
 * system's own, the same as the bar. A tap opens the search field at the top of the page, where
 * the keyboard cannot cover it.
 */
export function QuickSearchPill() {
  return (
    <Pressable
      style={styles.pill}
      accessibilityRole="search"
      accessibilityLabel="Quick search"
      onPress={() => {
        haptic.select();
        useQuickSearch.getState().setOpen(true);
      }}
    >
      <Icon name="magnifyingglass" size={16} color={colors.ink2} />
      <T variant="body" tone="ink2" numberOfLines={1} chrome>
        Quick search
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.l },
});
