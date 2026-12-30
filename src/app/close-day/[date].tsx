import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Settings, StyleSheet, View } from 'react-native';

import { formatLong, isISODate } from '@/domain/dates';
import { isFilled } from '@/domain/lines';
import type { ISODate } from '@/domain/types';
import { ChallengesRow } from '@/features/day/challenges-tile';
import { useActiveChallenges } from '@/features/day/day-layout';
import { MediaEditor } from '@/features/day/media-editor';
import { useDay, useToday } from '@/features/hooks';
import { clearFeeling } from '@/state/deletions';
import { useSavedTyping } from '@/state/drafts';
import { useJournal } from '@/state/journal';
import { Button, Field } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { FeelingDial } from '@/ui/feeling-dial';
import { Divider, Screen } from '@/ui/layout';
import { T } from '@/ui/text';
import { ModalHeader } from '@/ui/modal';
import { colors, space } from '@/ui/theme';
import { Room } from '@/ui/backdrop';
import { whole } from '@/features/whole';

const TITLE_LIMIT = 80;

/**
 * Whether saving today's entry ends on its closing page: once a day, and only when there is
 * something to show on it. Remembered on the phone only (it is not part of the journal).
 */
function closes(today: ISODate, title: string, writing: string): boolean {
  if (Settings.get('LTStreakShown') === today) return false;
  const { lines, days } = useJournal.getState();
  const hard = (days[today]?.feeling ?? 10) <= 3;
  const said = title.trim() !== '';
  // After a hard day there is only the title: without one, nothing.
  if (hard ? !said : !said && !writing.trim() && !isFilled(lines, today)) return false;
  Settings.set({ LTStreakShown: today });
  return true;
}

function CloseDaySheet() {
  const params = useLocalSearchParams<{ date: string; focus?: string }>();
  const today = useToday();
  const date = isISODate(params.date) ? params.date : today;
  const day = useDay(date);
  const challenges = useActiveChallenges();
  const [title, setTitle] = useState(day.title);
  const [writing, setWriting] = useState(day.writing);

  // Whatever is typed is in the journal at the next pause, however the sheet is closed (Save, X or a swipe down).
  useSavedTyping(title, (t) => {
    if ((useJournal.getState().days[date]?.title ?? '') !== t.trim())
      useJournal.getState().updateDay(date, (d) => void (d.title = t.trim()));
  });
  useSavedTyping(writing, (t) => {
    if ((useJournal.getState().days[date]?.writing ?? '') !== t.trim())
      useJournal.getState().updateDay(date, (d) => void (d.writing = t.trim()));
  });

  const save = () => {
    if (date === today && closes(today, title, writing)) {
      haptic.commit();
      // Its colour runs out from this button, wherever the keyboard has lifted it to.
      const top = Keyboard.metrics()?.screenY;
      router.replace(`/closing?date=${date}${top ? `&y=${Math.round(top - 44)}` : ''}`);
      return;
    }
    haptic.success();
    router.back();
  };

  return (
    <Room style={styles.fill}>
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
                onChange={(v) =>
                  v == null ? clearFeeling(date) : useJournal.getState().updateDay(date, (d) => void (d.feeling = v))
                }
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
    </Room>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  gap: { gap: space.m },
});

export default whole(CloseDaySheet);
