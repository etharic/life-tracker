import { usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';

import { QuickSearchPill } from '@/features/past/quick-search-pill';
import { useQuickSearch } from '@/state/quick-search';
import { colors } from '@/ui/theme';

/**
 * Five places: Today (do), Month (see), Look back (remember), Map (where), Plan (set up).
 * Scrolling down shrinks the bar to one circle holding the current tab (iOS 26), everywhere;
 * scrolling back up brings it back. On Look back, once it has shrunk, "Quick search" sits beside it.
 */
export default function TabsLayout() {
  const onLookBack = usePathname() === '/lookback';
  const pill = useQuickSearch((s) => s.minimized && !s.open);
  return (
    <NativeTabs tintColor={colors.accent} minimizeBehavior="onScrollDown">
      {onLookBack && pill ? (
        <NativeTabs.BottomAccessory>
          <QuickSearchPill />
        </NativeTabs.BottomAccessory>
      ) : null}
      <NativeTabs.Trigger name="(index)">
        <NativeTabs.Trigger.Icon sf={{ default: 'sun.max', selected: 'sun.max.fill' }} />
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(month)">
        <NativeTabs.Trigger.Icon sf={{ default: 'circle.dashed', selected: 'circle.circle.fill' }} />
        <NativeTabs.Trigger.Label>Month</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(lookback)">
        <NativeTabs.Trigger.Icon sf={{ default: 'book', selected: 'book.fill' }} />
        <NativeTabs.Trigger.Label>Look back</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(map)">
        <NativeTabs.Trigger.Icon sf={{ default: 'map', selected: 'map.fill' }} />
        <NativeTabs.Trigger.Label>Map</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(plan)">
        <NativeTabs.Trigger.Icon sf={{ default: 'square.and.pencil', selected: 'square.and.pencil' }} />
        <NativeTabs.Trigger.Label>Plan</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
