import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { addDays, daysBetween, formatTitle, isISODate, monthOf, weekDates, weekOf } from '@/domain/dates';
import type { ISODate } from '@/domain/types';
import { JournalGroup, NoSetupNote, TodayGroup, WeekGroup } from '@/features/day/day-layout';
import { useMonth, useToday } from '@/features/hooks';
import { Button } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Empty, Screen } from '@/ui/layout';
import { BACK_FROM_EDGE, Pager } from '@/ui/pager';
import { space } from '@/ui/theme';
import { useNeed, whole } from '@/features/whole';

/** Days are numbered from here, so the pages beside each other are days beside each other. */
const ZERO = '2000-01-01';

/** Any day. A past one is read-only until Edit is chosen and confirmed; fixing a tick then recomputes
 * rings, streaks and achievements. Swiped sideways, it goes to the day before or after. */
function DayScreen() {
  const params = useLocalSearchParams<{ date: string }>();
  const today = useToday();
  const valid = isISODate(params.date);
  const [date, setDate] = useState(valid ? params.date : today);
  const [editing, setEditing] = useState(false);

  if (!valid || params.date > today) {
    return (
      <Screen>
        <Stack.Screen options={{ title: '' }} />
        <Empty title="This day has not come yet" />
      </Screen>
    );
  }
  // Today has its own page; its rows and circles need the finger for themselves, as a day open for changes does.
  const past = date < today;
  const swipe = past && !editing;
  return (
    <>
      <Stack.Screen options={{ title: formatTitle(date), ...(swipe ? BACK_FROM_EDGE : null) }} />
      <Pager
        index={daysBetween(ZERO, date)}
        max={past ? daysBetween(ZERO, today) - 1 : undefined}
        swipe={swipe}
        onIndex={(i) => {
          haptic.select();
          setDate(addDays(ZERO, i));
        }}
        render={(i) => <DayPage date={addDays(ZERO, i)} editing={editing} setEditing={setEditing} />}
      />
    </>
  );
}

function DayPage({
  date,
  editing,
  setEditing,
}: {
  date: ISODate;
  editing: boolean;
  setEditing: (on: boolean) => void;
}) {
  const today = useToday();
  const month = useMonth(monthOf(date));
  const week = weekDates(weekOf(date));
  const ready = useNeed([week[0], date, week[6]]);
  const past = date < today;
  const locked = past && !editing;
  const askToEdit = () =>
    Alert.alert(
      `Edit ${formatTitle(date)}?`,
      'Changes to a past day also update your rings, streaks and achievements.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Edit',
          onPress: () => {
            haptic.select();
            setEditing(true);
          },
        },
      ],
    );
  if (ready !== true)
    return <Screen>{ready === 'failed' ? <Empty title="This day could not be read" /> : null}</Screen>;

  // A past day reads like an entry first: the journal, then that day's goals and hobbies, then its week.
  // It is shown as it was; Edit at the bottom, once confirmed, opens it for changes.
  return (
    <Screen>
      {!month.setup && !locked ? <NoSetupNote date={date} /> : null}
      <View style={styles.groups}>
        <JournalGroup date={date} isToday={date === today} full locked={locked} />
        <TodayGroup date={date} locked={locked} />
        <WeekGroup date={date} locked={locked} />
      </View>
      {past ? (
        <Button
          title={editing ? 'Done editing' : 'Edit this day'}
          kind={editing ? 'primary' : 'secondary'}
          icon={editing ? 'checkmark' : 'pencil'}
          onPress={editing ? () => setEditing(false) : askToEdit}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  groups: { gap: space.xxl },
});

export default whole(DayScreen);
