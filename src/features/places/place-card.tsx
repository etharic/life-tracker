import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { formatFull, yearOf } from '@/domain/dates';
import { feeling } from '@/domain/feelings';
import { daysAt, type Place } from '@/domain/places';
import type { ISODate } from '@/domain/types';
import { useDayLookup } from '@/features/hooks';
import { useNeed } from '@/features/whole';
import { landing, rubber } from '@/ui/gesture-math';
import { Divider } from '@/ui/layout';
import { appleSpring } from '@/ui/motion';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, GUTTER, space, TARGET } from '@/ui/theme';

const RISE = appleSpring(0.36);

/**
 * The days spent at a place, on a card over the foot of the map. It needs no answer, so the map stays as bright and as
 * usable as it was. Pulled down it follows the finger and leaves the way it came. Titles are read a year at a time.
 */
export function PlaceCard({ place, height, onClose }: { place: Place | null; height: number; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const tall = height + insets.bottom;
  const y = useSharedValue(tall);
  const from = useSharedValue(0);
  // Another pin changes what is on the card; no pin sends it away with its last days still on it.
  const [shown, setShown] = useState(place);
  if (place && place !== shown) setShown(place);
  const open = !!place;
  useEffect(() => {
    y.set(
      withSpring(
        open ? 0 : tall,
        { ...RISE, overshootClamping: !open },
        (f) => f && !open && scheduleOnRN(setShown, null),
      ),
    );
  }, [open, tall, y]);
  const pan = usePanGesture({
    onBegin: () => {
      'worklet';
      from.set(y.get());
    },
    onUpdate: (e) => {
      'worklet';
      const raw = from.get() + e.translationY;
      y.set(raw < 0 ? -rubber(-raw, tall) : raw);
    },
    onDeactivate: (e) => {
      'worklet';
      const away = landing(y.get(), e.velocityY) > tall * 0.45;
      y.set(
        withSpring(away ? tall : 0, { ...RISE, velocity: e.velocityY, overshootClamping: away }, (f) => {
          'worklet';
          if (f && away) scheduleOnRN(onClose);
        }),
      );
    },
  });
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));

  const days = useMemo(() => (shown ? daysAt(shown) : []), [shown]);
  if (!shown) return null;
  return (
    <Animated.View style={[styles.card, { height: tall }, style]} onAccessibilityEscape={onClose}>
      <GestureDetector gesture={pan}>
        <View style={styles.head}>
          <View style={styles.grip} />
          <T
            variant="title3"
            accessibilityRole="header"
            accessibilityActions={[{ name: 'close', label: 'Close' }]}
            onAccessibilityAction={onClose}
          >
            {days.length === 1 ? '1 day here' : `${days.length} days here`}
          </T>
        </View>
      </GestureDetector>
      <Days key={shown.id} days={days} foot={insets.bottom + space.l} />
    </Animated.View>
  );
}

function Days({ days, foot }: { days: ISODate[]; foot: number }) {
  const [upTo, setUpTo] = useState(1);
  const years = useMemo(() => [...new Set(days.map(yearOf))], [days]);
  return (
    <FlatList
      data={days}
      keyExtractor={(d) => d}
      renderItem={({ item }) => <DayRow date={item} read={years.indexOf(yearOf(item)) < upTo} />}
      ItemSeparatorComponent={Divider}
      onEndReached={() => setUpTo((n) => Math.min(years.length, n + 1))}
      onViewableItemsChanged={({ viewableItems }) => {
        const last = viewableItems[viewableItems.length - 1]?.item as ISODate | undefined;
        if (last) setUpTo((n) => Math.max(n, years.indexOf(yearOf(last)) + 1));
      }}
      contentContainerStyle={{ paddingBottom: foot }}
    />
  );
}

function DayRow({ date, read }: { date: ISODate; read: boolean }) {
  useNeed(read ? [date] : []);
  const day = useDayLookup()(date);
  const f = feeling(day?.feeling);
  return (
    <Press
      feedback="highlight"
      onPress={() => router.push(`/day/${date}`)}
      accessibilityLabel={`${formatFull(date)}. ${day?.title ?? ''}`}
    >
      <View style={styles.row}>
        <View style={[styles.bar, { backgroundColor: f?.color ?? colors.track }]} />
        <View style={styles.flex}>
          <T variant="footnote" tone="ink2">
            {formatFull(date)}
          </T>
          {day?.title ? (
            <T variant="journalBody" numberOfLines={1}>
              {day.title}
            </T>
          ) : null}
        </View>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: 'continuous',
    backgroundColor: colors.bg,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -4 },
  },
  head: { paddingTop: space.s, paddingBottom: space.m, paddingHorizontal: GUTTER, gap: space.m },
  grip: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.boxBorder },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TARGET + 8, paddingRight: GUTTER },
  bar: { width: 4, alignSelf: 'stretch', marginVertical: space.s, borderTopRightRadius: 2, borderBottomRightRadius: 2 },
});
