import type { ReactNode } from 'react';
import { useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';

/**
 * The room behind every page: a seat by the fire just before bed. The top is the plain paper
 * (so native headers and bars run into it with no seam); lower down the room warms, and an ember
 * glow rises from the lower left, where the hearth is. Every text colour still reads at 4.5:1
 * even in the warmest corner, on a ribbon too; lamplit daytime is kept the faintest for that reason.
 *
 * Painted as the page's own background (CSS gradients), never as a view of its own: iOS finds a
 * page's scroll view by following first children, and the tab bar only shrinks on scroll when it
 * finds it.
 */
const ROOM = {
  dark:
    'linear-gradient(to top right, rgba(226,110,40,0.07) 0%, rgba(226,110,40,0.025) 40%, rgba(226,110,40,0) 75%), ' +
    'linear-gradient(to bottom, #16110D 0%, #18110C 40%, #1A110B 75%, #1C110B 100%)',
  light:
    'linear-gradient(to top right, rgba(232,140,70,0.035) 0%, rgba(232,140,70,0.012) 40%, rgba(232,140,70,0) 75%), ' +
    'linear-gradient(to bottom, #FBF5EC 0%, #FBF4EA 40%, #FBF4E9 75%, #FBF3E8 100%)',
} as const;

export function useRoom(): ViewStyle {
  return { backgroundImage: ROOM[useColorScheme() === 'dark' ? 'dark' : 'light'] };
}

/** A page's outer view, with the room as its background. */
export function Room({ style, children }: { style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const room = useRoom();
  return <View style={[style, room]}>{children}</View>;
}
