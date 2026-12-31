import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { monthOf } from '@/domain/dates';
import { healthLine } from '@/domain/health';
import { before, daysOf } from '@/domain/places';
import type { ISODate } from '@/domain/types';
import { useJournal } from '@/state/journal';
import { needSide, useSide } from '@/state/side';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { space, TARGET } from '@/ui/theme';

/** What the phone knew about a day, in one quiet line under the feeling. Absent when it knew nothing. */
export function Around({ date }: { date: ISODate }) {
  const month = monthOf(date);
  const prior = before(month);
  const dayStart = useJournal((s) => s.settings.dayStartHour);
  const health = useSide((s) => s.health[month]);
  const own = useSide((s) => s.visits[month]);
  const earlier = useSide((s) => s.visits[prior]);
  const missing = !health || !own || !earlier;
  useEffect(() => {
    if (missing) void needSide([prior, month]);
  }, [missing, prior, month]);
  const line = healthLine(health?.[date]);
  const places = new Set(
    [...(earlier ?? []), ...(own ?? [])].filter((v) => daysOf(v, dayStart).includes(date)).map((v) => v.place),
  ).size;
  if (!line && !places) return null;
  return (
    <View style={styles.wrap}>
      {line ? (
        <Press onPress={() => router.push(`/past/health?month=${month}`)} accessibilityHint="Opens Health">
          <T variant="footnote" tone="ink2" style={styles.line}>
            {line}
          </T>
        </Press>
      ) : null}
      {places ? (
        <Press
          onPress={() => router.push(`/map?date=${date}`)}
          accessibilityHint="Shows them on the map"
          style={styles.places}
        >
          <T variant="footnote" weight="600" tone="accent">
            {places === 1 ? '1 place' : `${places} places`}
          </T>
        </Press>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingBottom: space.s, paddingHorizontal: space.l },
  line: { fontVariant: ['tabular-nums'], paddingVertical: space.xs },
  places: { minHeight: TARGET, justifyContent: 'center', alignSelf: 'flex-start' },
});
