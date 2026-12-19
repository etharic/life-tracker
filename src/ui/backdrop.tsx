import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, useColorScheme, View } from 'react-native';

/**
 * The room behind every page: a seat by the fire just before bed. The top is the plain paper
 * (so native headers and bars run into it with no seam); lower down the room warms, and an ember
 * glow rises from the lower left, where the hearth is. Fixed to the screen, it never scrolls.
 * Every text colour still reads at 4.5:1 even in the warmest corner, on a ribbon too (checked
 * against ink3 and the ember); lamplit daytime is kept the faintest for that reason.
 */
const ROOM = {
  dark: {
    base: ['#16110D', '#18110C', '#1A110B', '#1C110B'],
    glow: ['rgba(226,110,40,0.07)', 'rgba(226,110,40,0.025)', 'rgba(226,110,40,0)'],
  },
  light: {
    base: ['#FBF5EC', '#FBF4EA', '#FBF4E9', '#FBF3E8'],
    glow: ['rgba(232,140,70,0.035)', 'rgba(232,140,70,0.012)', 'rgba(232,140,70,0)'],
  },
} as const;

/**
 * The ribbon pages (Month, Look back, Plan) the other way round: the room in the faded colour and
 * the ribbons the deep one (`band`). Still at least 4.5:1 for every text colour, top to bottom.
 */
const LIFTED = {
  dark: {
    base: ['#2A211B', '#2B201A', '#2C1E16', '#2C1D14'],
    glow: ['rgba(226,110,40,0.07)', 'rgba(226,110,40,0.025)', 'rgba(226,110,40,0)'],
  },
  light: {
    base: ['#F3EADE', '#F2E9DC', '#F1E8DB', '#F1E7DA'],
    glow: ['rgba(232,140,70,0)', 'rgba(232,140,70,0)', 'rgba(232,140,70,0)'],
  },
} as const;

export function Backdrop({ lifted }: { lifted?: boolean }) {
  const room = (lifted ? LIFTED : ROOM)[useColorScheme() === 'dark' ? 'dark' : 'light'];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={room.base} locations={[0, 0.4, 0.75, 1]} style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={room.glow}
        locations={[0, 0.4, 0.75]}
        start={{ x: 0, y: 1 }}
        end={{ x: 0.85, y: 0.25 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
