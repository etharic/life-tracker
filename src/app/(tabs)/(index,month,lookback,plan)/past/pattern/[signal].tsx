import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { addDays } from '@/domain/dates';
import { goodDayPatterns, PATTERN_WINDOW, patternDays, SIGNALS } from '@/domain/patterns';
import { useDayLookup, useToday } from '@/features/hooks';
import { EntryRow } from '@/features/past/entry-row';
import { useNeed } from '@/features/whole';
import { Divider, Empty, Explainer, Screen, Section } from '@/ui/layout';

/** The days behind one good-day pattern: those with the habit, in the last 90 days, newest first. */
export default function PatternDays() {
  const { signal } = useLocalSearchParams<{ signal: string }>();
  const today = useToday();
  const ready = useNeed([addDays(today, 1 - PATTERN_WINDOW), today]);
  const day = useDayLookup();
  const s = SIGNALS.find((x) => x.id === signal);
  const list = useMemo(() => (s ? patternDays(day, today).filter(s.has) : []), [day, today, s]);
  const pattern = useMemo(() => goodDayPatterns(day, today).find((p) => p.signal === signal), [day, today, signal]);
  return (
    <>
      <Stack.Screen options={{ title: s?.label ?? 'Days', headerLargeTitleEnabled: false }} />
      <Screen>
        <Explainer>
          {pattern ? `${pattern.sentence} A pattern in your own days, not a cause.` : 'The last 90 days.'}
        </Explainer>
        {!ready ? null : list.length ? (
          <Section flush>
            {list.map((d, i) => (
              <View key={d.date}>
                {i > 0 ? <Divider /> : null}
                <EntryRow day={d} />
              </View>
            ))}
          </Section>
        ) : (
          <Empty title="No days to show" />
        )}
      </Screen>
    </>
  );
}
