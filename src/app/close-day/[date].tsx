import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Settings, StyleSheet, View } from 'react-native';

import { formatLong, isISODate } from '@/domain/dates';
import { isActive, runEndingToday } from '@/domain/progress';
import type { ISODate } from '@/domain/types';
import { ChallengesRow } from '@/features/day/challenges-tile';
import { useActiveChallenges } from '@/features/day/day-layout';
import { MediaEditor } from '@/features/day/media-editor';
import { useDay, useToday } from '@/features/hooks';
import { useJournal } from '@/state/journal';
import { Button, Field } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { FeelingDial } from '@/ui/feeling-dial';
import { Divider, Screen } from '@/ui/layout';
import { T } from '@/ui/text';
import { ModalHeader } from '@/ui/modal';
import { colors, space } from '@/ui/theme';
import { Backdrop } from '@/ui/backdrop';

const TITLE_LIMIT = 80;

/**
 * The run that today's entry makes, when it deserves the streak moment: today counts with what is
 * being saved, the run is at least two days, and the moment has not been shown today. Remembered
 * on the phone only (it is not part of the journal).
 */
function streakMoment(today: ISODate, title: string, writing: string): number {
  if (Settings.get('LTStreakShown') === today) return 0;
  const days = useJournal.getState().days;
  const cur = days[today];
  const counts = isActive(cur) || title.trim() !== '' || writing.trim() !== '';
  if (!counts) return 0;
  const n = runEndingToday(today, (d) => (d === today ? true : isActive(days[d])));
  if (n < 2) return 0;
  Settings.set({ LTStreakShown: today });
  return n;
}

export default function CloseDaySheet() {
  const params = useLocalSearchParams<{ date: string; focus?: string }>();
  const today = useToday();
  const date = isISODate(params.date) ? params.date : today;
  const day = useDay(date);
  const challenges = useActiveChallenges();
  const [title, setTitle] = useState(day.title);
  const [writing, setWriting] = useState(day.writing);

  // Whatever was typed is kept, however the sheet is closed (Save, X or a swipe down).
  const draft = useRef({ title, writing });
  useEffect(() => {
    draft.current = { title, writing };
  }, [title, writing]);
  useEffect(
    () => () => {
      const { title: t, writing: w } = draft.current;
      const cur = useJournal.getState().days[date];
      if ((cur?.title ?? '') !== t.trim() || (cur?.writing ?? '') !== w.trim()) {
        useJournal.getState().updateDay(date, (d) => {
          d.title = t.trim();
          d.writing = w.trim();
        });
      }
    },
    [date],
  );

  const save = () => {
    // Closing today in a way that keeps a run going earns the streak moment, once a day.
    const run = date === today ? streakMoment(today, title, writing) : 0;
    if (run) {
      haptic.commit();
      router.replace(`/streak?n=${run}`);
      return;
    }
    haptic.success();
    router.back();
  };

  return (
    <View style={styles.fill}>
      <Backdrop />
      <ModalHeader
        title={date === today ? 'Journal' : 'This day'}
        subtitle={formatLong(date)}
        onClose={() => router.back()}
      />
      <Screen footer={<Button title="Save" onPress={save} boxed />}>
        {/* Today's feeling is set on Today itself; a past day's is set here. All on the page, no boxes. */}
        {date === today ? null : (
          <>
            <View style={styles.gap}>
              <T variant="subhead" weight="600" tone="ink2" accessibilityRole="header">
                How did the day feel?
              </T>
              <FeelingDial
                value={day.feeling}
                onChange={(v) => useJournal.getState().updateDay(date, (d) => void (d.feeling = v))}
              />
            </View>
            <Divider inset={0} />
          </>
        )}
        <Field
          boxed
          // The field's name sits inside it, as its placeholder: no line spent on a label.
          value={title}
          onChangeText={setTitle}
          limit={TITLE_LIMIT}
          placeholder="One line for the day"
          accessibilityLabel="One line for the day"
          returnKeyType="next"
          autoCapitalize="sentences"
        />
        <Divider inset={0} />
        {/* Today's challenges, under the day's line: a row that opens them, as before. */}
        {date === today ? (
          <>
            <ChallengesRow active={challenges} />
            <Divider inset={0} />
          </>
        ) : null}
        <View style={styles.gap}>
          <Field
            boxed
            value={writing}
            onChangeText={setWriting}
            multiline
            minHeight={160}
            placeholder="Anything else about the day"
            accessibilityLabel="Anything else about the day"
            autoCapitalize="sentences"
            // Opened from a reminder: straight into writing.
            autoFocus={params.focus === 'writing'}
          />
          <MediaEditor owner={date} media={day.media} />
        </View>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  gap: { gap: space.m },
});
