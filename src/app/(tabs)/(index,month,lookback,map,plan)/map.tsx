import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Linking, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatLong, isISODate, monthOf } from '@/domain/dates';
import { before, countDays, daysOf } from '@/domain/places';
import { PlaceCard } from '@/features/places/place-card';
import { nativePlaces, PlacesMap } from '@/places/native';
import { useJournal } from '@/state/journal';
import { needPlaces, needSide, takeIn, useSide } from '@/state/side';
import { Room } from '@/ui/backdrop';
import { Button, TextAction } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Empty } from '@/ui/layout';
import { T } from '@/ui/text';
import { colors, GUTTER, radius, space, usePalette } from '@/ui/theme';

/**
 * Every place there was a day at, on Apple's map. Two fingers apart far enough and it is the globe. A pin tapped flies
 * there and shows its days. Opened from a day's page, only that day's places.
 */
export default function MapPage() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const day = isISODate(date) ? date : null;
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const places = useSide((s) => s.places);
  const visits = useSide((s) => s.visits);
  const dayStart = useJournal((s) => s.settings.dayStartHour);
  const [picked, setPicked] = useState<string | null>(null);
  const [access, setAccess] = useState(() => nativePlaces?.access() ?? 'denied');
  const [on, setOn] = useState(() => nativePlaces?.recording() ?? false);

  useEffect(() => {
    if (!places) void needPlaces();
  }, [places]);
  useEffect(() => {
    if (day && !(visits[monthOf(day)] && visits[before(monthOf(day))]))
      void needSide([before(monthOf(day)), monthOf(day)]);
  }, [day, visits]);
  useFocusEffect(useCallback(() => void takeIn(), []));
  // The answer to iOS's question, or a change in Settings.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setAccess(nativePlaces?.access() ?? 'denied');
    });
    return () => sub.remove();
  }, []);

  const pins = useMemo(() => {
    const own = day
      ? new Set(
          [...(visits[before(monthOf(day))] ?? []), ...(visits[monthOf(day)] ?? [])]
            .filter((v) => daysOf(v, dayStart).includes(day))
            .map((v) => v.place),
        )
      : null;
    return (places ?? [])
      .filter((x) => !own || own.has(x.id))
      .map((x) => ({ id: x.id, lat: x.lat, lon: x.lon, days: countDays(x) }));
  }, [places, visits, day, dayStart]);
  const chosen = places?.find((x) => x.id === picked) ?? null;
  const cardHeight = Math.round(height * 0.42);

  const start = () => {
    haptic.commit();
    nativePlaces?.record(true);
    setOn(true);
  };
  const title = day ? formatLong(day) : 'Map';
  if (places && !pins.length && !day)
    return (
      <Room style={[styles.fill, styles.center]}>
        <Stack.Screen options={{ title }} />
        {!on ? (
          <Empty
            title="Your places"
            body="This iPhone can note where your days were spent: only coordinates and times, kept in your journal. iOS asks twice; choose “Allow While Using App”, then “Change to Always Allow”."
            action={<Button title="Start recording places" onPress={start} />}
          />
        ) : (
          <Empty
            title="No places yet"
            body={
              access === 'always'
                ? 'Each place you stay at appears here by itself.'
                : 'Places can only be recorded with “Always” in this app’s Location setting.'
            }
            action={
              access === 'always' ? undefined : (
                <Button title="Open Settings" kind="secondary" onPress={() => void Linking.openSettings()} />
              )
            }
          />
        )}
      </Room>
    );
  return (
    <View style={styles.fill}>
      <Stack.Screen options={{ title }} />
      <PlacesMap
        style={styles.fill}
        pins={pins}
        picked={picked}
        covered={chosen ? cardHeight + insets.bottom : 0}
        tint={p.accentStrong}
        onPick={(e) => {
          const id = e.nativeEvent.id || null;
          if (id) haptic.select();
          setPicked(id);
        }}
      />
      {on && access !== 'always' ? (
        <View style={[styles.note, { top: insets.top + space.s }]}>
          <T variant="footnote" style={styles.flex}>
            Recording needs “Always” in Settings
          </T>
          <TextAction title="Open" onPress={() => void Linking.openSettings()} />
        </View>
      ) : null}
      <PlaceCard place={chosen} height={cardHeight} onClose={() => setPicked(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  flex: { flex: 1 },
  center: { justifyContent: 'center', paddingHorizontal: GUTTER },
  note: {
    position: 'absolute',
    left: GUTTER,
    right: GUTTER,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space.l,
    paddingRight: space.m,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
  },
});
