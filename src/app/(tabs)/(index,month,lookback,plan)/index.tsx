import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Pressable, Settings, StyleSheet, View } from 'react-native';
import Animated, { useSharedValue, withTiming } from 'react-native-reanimated';

import { formatTitle, monthOf } from '@/domain/dates';
import { unjudgedMisogi } from '@/domain/misogi';
import { isActive } from '@/domain/progress';
import { misogiOf, NAMES } from '@/domain/names';
import { AllDone } from '@/features/day/all-done';
import { JournalGroup, NoSetupNote, WeekGroup } from '@/features/day/day-layout';
import { FeelingToday } from '@/features/day/feeling-today';
import { HabitStrips, STRIP_LANE } from '@/features/day/habit-strips';
import { orderedGoals, orderedHobbies, useDay, useMonth, usePrompts, useStreaks, useToday } from '@/features/hooks';
import { PromptCard, UpkeepRow } from '@/features/prompts/prompt-card';
import { judgeMisogi } from '@/features/year/commit';
import { useJournal } from '@/state/journal';
import { haptic } from '@/ui/haptics';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { Screen, TopBar } from '@/ui/layout';
import { RibbonReach } from '@/ui/ribbon';
import { T } from '@/ui/text';
import { colors, GUTTER, space } from '@/ui/theme';
import { useBump } from '@/ui/use-pop';
import { Flame } from '@/ui/flame';
import { EASE_OUT, RM } from '@/ui/motion';
import { RollingText } from '@/ui/rolling-text';

const days_ = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/**
 * The streak in the navigation bar: a flame and a number, bumping when it grows. A tap opens the
 * week and the record; held, the longest run and the days written this year take the title's
 * place for as long as the finger stays down.
 */
function Streak({ days, onHold, hint }: { days: number; onHold: (on: boolean) => void; hint: string }) {
  const bump = useBump(days);
  // A ref, not state: the release must see the hold even before a re-render.
  const held = useRef(false);
  if (days < 1) return null;
  return (
    <Pressable
      onPress={() => router.push('/streak?view=1')}
      onLongPress={() => {
        haptic.select();
        held.current = true;
        onHold(true);
      }}
      delayLongPress={220}
      onPressOut={() => {
        if (!held.current) return;
        held.current = false;
        onHold(false);
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`${days}-day streak`}
      accessibilityHint={`Shows this week and your record. ${hint}`}
    >
      <Animated.View style={[styles.streak, bump]}>
        <Flame size={17} />
        <RollingText
          variant="subhead"
          weight="700"
          style={[styles.tabular, styles.streakText]}
          chrome
          text={String(days)}
        />
      </Animated.View>
    </Pressable>
  );
}

/**
 * The day's shortcuts: Kevin's Rule done today (stamped on the Month page), this year's defining
 * moment happened today (opens its editor, kept in Look back), and, while this year's misogi is
 * not yet judged, "Misogi done today" (the same action as holding the misogi on Look back).
 */
function DayMenu() {
  const today = useToday();
  const monthId = monthOf(today);
  const month = useMonth(monthId);
  const years = useJournal((s) => s.years);
  const rule = month.setup?.extremeThing;
  const done = month.extremeDone === true;
  const misogi = unjudgedMisogi(years, today);
  const open = () => {
    type Action = { label: string; run: () => void };
    const actions: Action[] = [];
    if (rule)
      actions.push({
        label: done ? `${NAMES.kevin}: not done after all` : `${NAMES.kevin} done today`,
        run: () => {
          useJournal.getState().updateMonth(monthId, (m) => {
            m.extremeDone = done ? null : true;
            m.extremeDoneOn = done ? null : today;
          });
          if (done) haptic.select();
          else haptic.success();
        },
      });
    if (misogi)
      actions.push({
        label: `${NAMES.misogi} done today`,
        run: () => {
          haptic.success();
          void judgeMisogi(misogi.year, true, today);
        },
      });
    actions.push({
      label: `${NAMES.defining} today`,
      run: () => router.push(`/year-close/${today.slice(0, 4)}?mode=edit&date=${today}`),
    });
    const options = [...actions.map((a) => a.label), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: rule ? `${NAMES.kevin}: ${rule}` : undefined,
        message: misogi ? `${misogiOf(misogi.year)}: ${misogi.misogi.text}` : undefined,
        options,
        cancelButtonIndex: options.length - 1,
        destructiveButtonIndex: rule && done ? 0 : undefined,
      },
      (i) => {
        if (i < actions.length) actions[i].run();
      },
    );
  };
  return (
    <Press onPress={open} hitSlop={10} accessibilityLabel="More for today" style={styles.more}>
      <Icon name="ellipsis" size={18} color={colors.ink} weight="semibold" />
    </Press>
  );
}

/**
 * Today, top to bottom: what is due (a prompt card, only when something is), how today felt,
 * the journal row (which opens the entry, challenges inside it), then this week's commitments.
 * No cards: each section is on the paper, told apart by its heading and the space around it.
 * The goals and hobbies are not in the page: they are two strips down the screen's edges from its
 * middle, where a thumb reaches them, and the page keeps a lane clear for them on each side.
 */
export default function TodayScreen() {
  const today = useToday();
  const prompts = usePrompts();
  const { current, longest } = useStreaks();
  const days = useJournal((s) => s.days);
  const year = today.slice(0, 4);
  const thisYear = useMemo(
    () => Object.values(days).filter((d) => d.date.startsWith(year) && isActive(d)).length,
    [days, year],
  );
  const record =
    current > 0 && current >= longest
      ? 'Your longest run yet.'
      : longest > 0
        ? `Your longest run is ${days_(longest)}.`
        : 'No run yet.';
  const written = `${days_(thisYear)} written in ${year}.`;
  const held = useSharedValue(0);
  const hold = (on: boolean) =>
    held.set(withTiming(on ? 1 : 0, { duration: on ? 180 : 140, easing: EASE_OUT, reduceMotion: RM }));
  const month = useMonth(monthOf(today));
  const day = useDay(today);
  const setupSkipped = !month.setup && !prompts.some((p) => p.kind === 'setup');
  const setup = month.setup;
  const allDone =
    !!setup && orderedGoals(setup).every((c) => day.goals[c]) && orderedHobbies(setup).every((c) => day.hobbies[c]);
  // The strips own the screen's edges only when there is a month to tick.
  const lane = setup ? STRIP_LANE : GUTTER;
  // Until the first circle is held, one quiet line in the page says how. Kept on the phone.
  const [learned, setLearned] = useState(() => !!Settings.get('LTRingsLearned'));
  const learn = () => {
    Settings.set({ LTRingsLearned: 1 });
    setLearned(true);
  };

  return (
    <View style={styles.fill}>
      <Screen topInset tabRoot contentContainerStyle={{ paddingHorizontal: lane }}>
        <View style={{ marginHorizontal: GUTTER - lane }}>
          <TopBar
            title={formatTitle(today)}
            cover={{
              shown: held,
              content: (
                <>
                  <T variant="headline" numberOfLines={1} adjustsFontSizeToFit>
                    {record}
                  </T>
                  <T variant="subhead" tone="ink2" numberOfLines={1} adjustsFontSizeToFit>
                    {written}
                  </T>
                </>
              ),
            }}
            trailing={
              <View style={styles.trailing}>
                <Streak days={current} onHold={hold} hint={`${record} ${written}`} />
                <DayMenu />
              </View>
            }
          />
        </View>
        <RibbonReach.Provider value={lane}>
          <PromptCard prompts={prompts} />
          {setupSkipped ? <NoSetupNote date={today} /> : null}
          <View style={styles.groups}>
            <FeelingToday date={today} />
            <AllDone date={today} done={allDone} streak={current} />
            {/* The journal: one card that opens the entry (challenges are inside it). */}
            <View>
              {/* One line, as in 1.28: the pulsing circle, Journal, and the arrow. */}
              <JournalGroup
                date={today}
                isToday
                titled={false}
                hideFeeling
                oneLine
                wide={!prompts.some((p) => p.kind !== 'backup')}
              />
              {setup && !learned ? (
                <T variant="footnote" tone="ink2" style={styles.tip}>
                  Touch and hold a circle to tick it off. Goals on the left, hobbies on the right.
                </T>
              ) : null}
            </View>
            <WeekGroup date={today} />
            <UpkeepRow prompts={prompts} />
          </View>
        </RibbonReach.Provider>
      </Screen>
      <HabitStrips date={today} learned={learned} onLearn={learn} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tip: { textAlign: 'center', paddingTop: space.s },
  groups: { gap: space.xxxl },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  more: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  streakText: { color: colors.flame },
  tabular: { fontVariant: ['tabular-nums'] },
});
