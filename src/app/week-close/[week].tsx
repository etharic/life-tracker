import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { chainSource, weekSuggestions } from '@/domain/chain';
import { formatLong, monthOfWeek, weekIndexInMonth, weekSunday } from '@/domain/dates';
import { WeekItems } from '@/features/day/week-items';
import { useWeek } from '@/features/hooks';
import { dropDraft, useKept } from '@/state/drafts';
import { useJournal } from '@/state/journal';
import { Button } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Divider, Screen, ScreenHeader } from '@/ui/layout';
import { ModalHeader } from '@/ui/modal';
import { SuggestPicker } from '@/ui/suggest-picker';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';
import { Room } from '@/ui/backdrop';
import { whole } from '@/features/whole';

/** Sunday: tick the weekly checks and name the week's highlight. */
function CloseWeek() {
  const { week } = useLocalSearchParams<{ week: string }>();
  const valid = typeof week === 'string' && /^\d{4}-W\d{2}$/.test(week);
  const w = valid ? week : '2000-W01';
  const rec = useWeek(w);
  const days = useJournal((s) => s.days);
  const [highlight, setHighlight] = useKept(`week-close:${w}`, 'highlight', rec.highlight);
  const month = useJournal((s) => s.months[monthOfWeek(w)]);
  const [fromDay, setFromDay] = useKept<string | null>(
    `week-close:${w}`,
    'fromDay',
    month?.weekHighlightFrom[w] ?? null,
  );
  const items = useMemo(() => weekSuggestions(w, days), [w, days]);

  if (!valid) return null;

  const done = () => {
    useJournal.getState().updateWeek(w, (x) => {
      x.highlight = highlight.trim();
      x.closed = true;
    });
    // The day it came from, also when it was reworded.
    useJournal.getState().updateMonth(monthOfWeek(w), (m) => {
      if (fromDay && highlight.trim()) m.weekHighlightFrom[w] = fromDay;
      else delete m.weekHighlightFrom[w];
    });
    dropDraft(`week-close:${w}`);
    haptic.success();
    router.back();
  };

  return (
    <Room style={styles.fill}>
      <ModalHeader title="" onClose={() => router.back()} />
      <Screen
        footer={
          <View style={styles.footer}>
            <Button title="Done" onPress={done} />
            <Button title="Not now" kind="plain" onPress={() => router.back()} />
          </View>
        }
      >
        <ScreenHeader overline={formatLong(weekSunday(w))} title={`Close week ${weekIndexInMonth(w)}`} />
        {/* The week's commitments, the same capsules as on Today: tick what got done. */}
        <WeekItems week={w} date={weekSunday(w)} interactive />
        <T variant="footnote" tone="ink2" style={styles.hint}>
          Tick anything you did this week.
        </T>
        <Divider inset={0} />
        <SuggestPicker
          label="Highlight of the week"
          items={items}
          value={highlight}
          from={fromDay ? `day:${fromDay}` : null}
          onChange={(t, from) => {
            setHighlight(t);
            setFromDay(chainSource(from?.key)?.ref ?? null);
          }}
          placeholder="Got the interview invite"
          heading="Or use one of this week’s days"
        />
      </Screen>
    </Room>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  footer: { gap: space.xs },
  hint: { marginTop: -space.s },
});

export default whole(CloseWeek);
