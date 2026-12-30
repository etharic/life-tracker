import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { weekDates, weekdayShort, weekOf } from '@/domain/dates';
import { isActive } from '@/domain/progress';
import { useStreaks, useToday, useDayLookup } from '@/features/hooks';
import { Button } from '@/ui/controls';
import { Icon } from '@/ui/icon';
import { CELEBRATE, RM } from '@/ui/motion';
import { RollingText } from '@/ui/rolling-text';
import { T } from '@/ui/text';
import { BIG, colors, space, usePalette } from '@/ui/theme';

/** When the flame starts to flicker, after it has landed. */
const BEAT = 650;

/** The run, opened from the flame on Today: this week, and how far the record is. */
export default function StreakMoment() {
  const { current: n, longest } = useStreaks();
  const today = useToday();
  const day = useDayLookup();
  const flame = useSharedValue(0);
  const flicker = useSharedValue(1);
  useEffect(() => {
    flame.set(withSpring(1, CELEBRATE));
    flicker.set(
      withDelay(
        BEAT,
        withRepeat(
          withSequence(
            withTiming(1.06, { duration: 700, reduceMotion: RM }),
            withTiming(1, { duration: 700, reduceMotion: RM }),
          ),
          -1,
          true,
        ),
      ),
    );
  }, [flame, flicker]);
  const flameStyle = useAnimatedStyle(() => ({
    opacity: flame.get(),
    transform: [{ scale: (0.4 + flame.get() * 0.6) * flicker.get() }, { translateY: (1 - flame.get()) * 40 }],
  }));

  const record = n >= longest && n > 0;
  const line = record
    ? n === 2
      ? 'Two days in a row. Tomorrow makes three.'
      : 'Your longest run yet.'
    : n === 0
      ? 'Write today to start a new run.'
      : `${longest - n} more ${longest - n === 1 ? 'day' : 'days'} to beat your record of ${longest}.`;

  return (
    <SafeAreaView style={styles.fill}>
      <View style={styles.body}>
        <View style={styles.flameWrap}>
          <Animated.View style={flameStyle}>
            <Icon name="flame.fill" size={132} color={colors.flame} />
          </Animated.View>
        </View>
        <View style={styles.count} accessible accessibilityLabel={`${n}-day streak`}>
          <RollingText variant="pageTitle" style={styles.number} text={String(n)} />
          <T variant="title3" tone="ink2" center>
            {n === 1 ? 'day in a row' : 'days in a row'}
          </T>
        </View>
        <Week today={today} active={(d) => isActive(day(d))} />
        <T variant="body" tone="ink2" center style={styles.line}>
          {line}
        </T>
      </View>
      <View style={styles.footer}>
        <Button title="Continue" onPress={() => router.back()} />
      </View>
    </SafeAreaView>
  );
}

/** This week, Monday to Sunday: a filled circle for each day in the journal. */
function Week({ today, active }: { today: string; active: (d: string) => boolean }) {
  const p = usePalette();
  return (
    <View style={styles.week}>
      {weekDates(weekOf(today)).map((d) => (
        <View key={d} style={styles.dayCol}>
          <T variant="caption" weight={d === today ? '700' : '500'} tone={d === today ? 'ink' : 'ink2'} chrome>
            {weekdayShort(d).slice(0, 2)}
          </T>
          <Dot on={active(d)} future={d > today} flame={p.flame} track={p.track} />
        </View>
      ))}
    </View>
  );
}

function Dot({ on, future, flame, track }: { on: boolean; future: boolean; flame: string; track: string }) {
  return (
    <View style={[styles.dot, { backgroundColor: future ? 'transparent' : track, borderColor: track }]}>
      {on ? (
        <View style={[styles.dotFill, { backgroundColor: flame }]}>
          <Icon name="checkmark" size={13} color="#FFFFFF" weight="bold" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingHorizontal: space.xl },
  flameWrap: { width: 220, height: 170, alignItems: 'center', justifyContent: 'center' },
  count: { alignItems: 'center', gap: space.xs },
  number: { ...BIG, color: colors.flame, fontVariant: ['tabular-nums'] },
  week: { flexDirection: 'row', gap: space.s },
  dayCol: { alignItems: 'center', gap: space.xs },
  dot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotFill: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  line: { maxWidth: 300 },
  footer: { padding: space.l },
});
