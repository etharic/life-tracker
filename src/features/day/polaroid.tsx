import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** Photos just taken with the app's camera, until they have been shown once. */
export const developing = new Set<string>();

const MS = 1500;

/**
 * Laid over a photo just taken: the pale film it starts as. A blurred, washed-out picture comes up
 * out of the cream first, then the sharp one with its full colours, as an instant photo does. The
 * photo itself is already saved and lies underneath. A tap skips it.
 */
export function Developing({ path, uri }: { path: string; uri?: string }) {
  const reduced = useReducedMotion();
  const [on, setOn] = useState(() => developing.has(path));
  const v = useSharedValue(0);
  useEffect(() => {
    if (!on) return;
    developing.delete(path);
    const end = () => setOn(false);
    v.set(
      withTiming(1, { duration: reduced ? 400 : MS, easing: Easing.inOut(Easing.quad) }, (f) => f && scheduleOnRN(end)),
    );
  }, [on, path, reduced, v]);
  const soft = useAnimatedStyle(() => ({ opacity: interpolate(v.get(), [0, 0.45, 1], [1, 1, 0]) }));
  const film = useAnimatedStyle(() => ({ opacity: interpolate(v.get(), [0, 0.2, 0.8, 1], [1, 0.94, 0.22, 0]) }));
  const warm = useAnimatedStyle(() => ({ opacity: interpolate(v.get(), [0, 0.35, 1], [0, 0.35, 0]) }));
  if (!on) return null;
  return (
    <Pressable style={StyleSheet.absoluteFill} onPress={() => setOn(false)} accessible={false}>
      <Animated.View style={[StyleSheet.absoluteFill, soft]}>
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={6} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.warm, warm]} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.film, film]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  film: { backgroundColor: '#EFE6D6' },
  warm: { backgroundColor: '#C98A4B' },
});
