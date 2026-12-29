import { router } from 'expo-router';
import { ActionSheetIOS, StyleSheet, View } from 'react-native';

import { misogiRibbon } from '@/domain/misogi';
import { misogiOf } from '@/domain/names';
import { useToday } from '@/features/hooks';
import { useJournal } from '@/state/journal';
import { AddButton } from '@/ui/controls';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { Divider } from '@/ui/layout';
import { Press } from '@/ui/press';
import { Ribbon } from '@/ui/ribbon';
import { T } from '@/ui/text';
import { colors, space, TARGET } from '@/ui/theme';

import { DoneStamp } from '@/features/month/done-stamp';

import { judgeMisogi } from './commit';

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
const prev = (y: string) => String(Number(y) - 1);

/**
 * The misogi on Look back, all year round: a ribbon with this year's one hard thing in the serif
 * and where it stands. It can be set, changed or marked done at any time, not only at the year
 * review. Held, it is stamped done over its text (held again, the stamp comes off), as Kevin's
 * Rule on Month;
 * a tap offers to change it or open the year.
 * A misogi for year Y is kept on year Y-1's record (it is chosen at that review), so setting or
 * changing it opens that year's editor. Last year's, while still not judged, and next year's, once
 * chosen, show under it.
 */
export function MisogiRibbon() {
  const today = useToday();
  const years = useJournal((s) => s.years);
  const { year: Y, current: cur, last, upcoming, toSet } = misogiRibbon(years, today);
  const edit = (forYear: string) => router.push(`/misogi/${prev(forYear)}`);
  const status = !cur
    ? ''
    : cur.status === 'done'
      ? 'done'
      : cur.status === 'not-this-time'
        ? 'not this time'
        : cur.status === 'ask'
          ? 'did you do it?'
          : `${days(cur.days)} left`;

  const done = cur?.status === 'done';
  const doneOn = years[prev(Y)]?.nextMisogi?.doneOn ?? null;
  // The same mark as Today's "Misogi done today": stamped with the day it was held.
  const toggleDone = () => {
    if (!cur) return;
    if (done) {
      useJournal.getState().recordMisogi(Y, null);
      haptic.select();
    } else {
      haptic.success();
      void judgeMisogi(Y, true, today);
    }
  };

  const open = () => {
    if (!cur) return edit(Y);
    type Action = { label: string; run: () => void };
    const actions: Action[] = [];
    actions.push({ label: 'Change it', run: () => edit(Y) });
    actions.push({ label: 'Open the year', run: () => router.push(`/past/year/${prev(Y)}`) });
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: misogiOf(Y),
        message: cur.text,
        options: [...actions.map((a) => a.label), 'Cancel'],
        cancelButtonIndex: actions.length,
      },
      (i) => {
        if (i < actions.length) actions[i].run();
      },
    );
  };

  return (
    <Ribbon label="Misogi" tint={colors.accent}>
      {cur ? (
        <Press
          feedback="highlight"
          onPress={open}
          onLongPress={toggleDone}
          delayLongPress={400}
          containerStyle={last || upcoming || toSet ? undefined : styles.grow}
          accessibilityLabel={`${misogiOf(Y)}: ${cur.text}. ${status}`}
          accessibilityHint={
            done
              ? 'Hold to mark not done. Tap to change it or open the year'
              : 'Hold to mark done. Tap to change it or open the year'
          }
          accessibilityActions={[{ name: 'longpress', label: done ? 'Mark not done' : 'Mark done' }]}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && toggleDone()}
          style={[styles.line, !last && !upcoming && !toSet && styles.grow]}
        >
          <View style={styles.flex}>
            <T variant="journalTitle">{cur.text}</T>
            {done ? null : (
              <T variant="footnote" tone={cur.status === 'ask' ? 'accent' : 'ink2'}>
                {`${Y}, ${status}`}
              </T>
            )}
            {done ? <DoneStamp date={doneOn} fresh={doneOn === today} /> : null}
          </View>
          <Icon name="chevron.right" size={13} color={colors.ink3} weight="semibold" />
        </Press>
      ) : (
        <View style={styles.line}>
          <T variant="body" tone="ink2" style={styles.flex}>
            {`No misogi for ${Y} yet: one hard thing to do this year.`}
          </T>
          <AddButton onPress={() => edit(Y)} label={`Set the misogi for ${Y}`} />
        </View>
      )}
      {last ? (
        <>
          <Divider inset={space.s} />
          <Press
            feedback="highlight"
            onPress={() => router.push(`/past/year/${prev(prev(Y))}`)}
            accessibilityLabel={`${misogiOf(prev(Y))}: ${last.text}. Did you do it?`}
            style={styles.line}
          >
            <View style={styles.flex}>
              <T variant="body">{last.text}</T>
              <T variant="footnote" tone="accent">{`${prev(Y)}, did you do it?`}</T>
            </View>
            <Icon name="chevron.right" size={13} color={colors.ink3} weight="semibold" />
          </Press>
        </>
      ) : null}
      {upcoming ? (
        <>
          <Divider inset={space.s} />
          <Press
            feedback="highlight"
            onPress={() => router.push(`/misogi/${Y}`)}
            accessibilityLabel={`${misogiOf(String(Number(Y) + 1))}: ${upcoming.text}. Starts 1 January. Change it`}
            style={styles.line}
          >
            <View style={styles.flex}>
              <T variant="body">{upcoming.text}</T>
              <T variant="footnote" tone="ink2">{`${Number(Y) + 1}, starts 1 January`}</T>
            </View>
            <Icon name="chevron.right" size={13} color={colors.ink3} weight="semibold" />
          </Press>
        </>
      ) : null}
      {toSet ? (
        <>
          <Divider inset={space.s} />
          <View style={styles.line}>
            <T variant="body" tone="ink2" style={styles.flex}>
              {`No misogi for ${toSet} yet: one hard thing to do next year.`}
            </T>
            <AddButton onPress={() => edit(toSet)} label={`Set the misogi for ${toSet}`} />
          </View>
        </>
      ) : null}
    </Ribbon>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  // Alone in its ribbon, the misogi sits in the middle of it, as Kevin's Rule does.
  grow: { flexGrow: 1 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: TARGET + 8,
    paddingHorizontal: space.s,
    paddingVertical: space.s,
  },
});
