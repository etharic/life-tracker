import { Stack } from 'expo-router/stack';
import { useColorScheme } from 'react-native';

import { colors, palette, ROUNDED } from '@/ui/theme';

export const unstable_settings = {
  index: { anchor: 'index' },
  month: { anchor: 'month' },
  lookback: { anchor: 'lookback' },
  map: { anchor: 'map' },
  plan: { anchor: 'plan' },
};

const TITLES: Record<string, string> = {
  index: 'Today',
  month: 'Month',
  lookback: 'Look back',
  map: 'Map',
  plan: 'Plan',
};

/**
 * One stack per tab, sharing the pushed screens (any day, any month, Look back lists),
 * so the tab bar stays visible everywhere.
 */
export default function TabStack({ segment }: { segment: string }) {
  const root = segment.match(/\((.*)\)/)?.[1] ?? 'index';
  // The native navigation bar takes plain colours, so it gets the palette of the current appearance.
  const p = palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
  return (
    <Stack
      screenOptions={{
        contentStyle: { backgroundColor: colors.bg },
        headerStyle: { backgroundColor: p.bg },
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerLargeStyle: { backgroundColor: p.bg },
        headerTintColor: p.accent,
        // Every page title rounded, like the tab pages' own titles (SF Pro Rounded).
        headerTitleStyle: { color: p.ink, fontFamily: ROUNDED, fontWeight: '700' },
        headerLargeTitleStyle: { color: p.ink, fontFamily: ROUNDED, fontWeight: '700', fontSize: 30 },
        headerBackButtonDisplayMode: 'minimal',
      }}
    >
      {/* Tab screens draw one compact title line themselves: no empty bar above it. Pushed screens keep the native bar. */}
      <Stack.Screen name={root} options={{ title: TITLES[root] ?? '', headerShown: false }} />
    </Stack>
  );
}
