import { useEffect, useState } from 'react';
import { Settings, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { monthOf } from '@/domain/dates';
import {
  CATEGORY_LABEL,
  formatHours,
  hobbyHours,
  HOUR_PER_TICK,
  type GoalCategory,
  type HobbyCategory,
  type ISODate,
} from '@/domain/types';
import { orderedGoals, orderedHobbies, useDay, useMonth } from '@/features/hooks';
import { useJournal } from '@/state/journal';
import { haptic } from '@/ui/haptics';
import { enterSoft, exitSoft } from '@/ui/motion';
import { T } from '@/ui/text';
import { colors, radius, space } from '@/ui/theme';

import { GoalInfo, HabitDot, HoursRow } from './day-layout';
import { STRIP_DOT, STRIP_GAP, takeIntro, WaveGroup } from './today-board';

/** From the screen's edge to a strip's circles. */
const EDGE = 6;
/**
 * The lane a strip keeps for itself on each side of Today. The page's content starts after it,
 * so nothing ever sits under a circle.
 */
export const STRIP_LANE = EDGE + STRIP_DOT + 6;

/**
 * Today's goals and hobbies, where a thumb reaches them (after the one-handed reach zones of
 * iOS): two strips down the screen's edges, starting at its middle, goals on the left and hobbies
 * on the right, four circles each. They stay put while the page scrolls. Hold a circle to tick
 * it; a tap on a goal names it beside its circle, a tap on a hobby opens its time beside it.
 */
export function HabitStrips({ date }: { date: ISODate }) {
  const { height } = useWindowDimensions();
  const setup = useMonth(monthOf(date)).setup;
  const day = useDay(date);
  const [timing, setTiming] = useState<HobbyCategory | null>(null);
  const [info, setInfo] = useState<GoalCategory | null>(null);
  const [intro] = useState(takeIntro);
  // Until the first circle is held, one line beside the strips says how. Kept on the phone.
  const [learned, setLearned] = useState(() => !!Settings.get('LTRingsLearned'));
  const learn = () => {
    if (learned) return;
    Settings.set({ LTRingsLearned: 1 });
    setLearned(true);
  };
  useEffect(() => {
    if (!info) return;
    const t = setTimeout(() => setInfo(null), 3200);
    return () => clearTimeout(t);
  }, [info]);
  // Simulator check only: `-LTOpen hours` opens the first hobby's time, `goal` names the first goal.
  useEffect(() => {
    const seq: unknown = Settings.get('LTOpen');
    if (typeof seq !== 'string' || !setup) return;
    const timers = seq.split(',').map((k, i) =>
      setTimeout(
        () => {
          if (k === 'hours') setTiming(orderedHobbies(setup)[0]);
          if (k === 'goal') setInfo(orderedGoals(setup)[0]);
        },
        1200 * (i + 1),
      ),
    );
    return () => timers.forEach(clearTimeout);
    // Once, at launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!setup]);
  if (!setup) return null;

  const goals = orderedGoals(setup);
  const hobbies = orderedHobbies(setup);
  const goalsDone = goals.filter((c) => day.goals[c]).length;
  const hobbiesDone = hobbies.filter((c) => day.hobbies[c]).length;
  const { updateDay } = useJournal.getState();
  const top = Math.round(height / 2);
  /** The vertical middle of circle i, from the strip's top. */
  const rowTop = (i: number) => top + i * (STRIP_DOT + STRIP_GAP);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View style={[styles.strip, { top, left: EDGE }]}>
        <WaveGroup done={goalsDone} intro={intro} offset={0} vertical>
          {goals.map((c) => (
            <HabitDot
              key={c}
              date={date}
              size={STRIP_DOT}
              kind="goal"
              category={c}
              label={setup.goals[c].text}
              caption={CATEGORY_LABEL[c]}
              checked={day.goals[c]}
              star={c === setup.priority}
              starLabel="priority goal"
              selected={info === c}
              onToggle={() => {
                learn();
                updateDay(date, (d) => void (d.goals[c] = !d.goals[c]));
              }}
              onTap={() => {
                haptic.select();
                setTiming(null);
                setInfo((x) => (x === c ? null : c));
              }}
            />
          ))}
        </WaveGroup>
      </View>
      <View style={[styles.strip, { top, right: EDGE }]}>
        <WaveGroup done={hobbiesDone} intro={intro} offset={4} vertical>
          {hobbies.map((c) => {
            const hours = hobbyHours(day, c);
            return (
              <HabitDot
                key={c}
                date={date}
                size={STRIP_DOT}
                kind="hobby"
                category={c}
                label={setup.hobbies[c].text}
                caption={CATEGORY_LABEL[c]}
                checked={day.hobbies[c]}
                star={c === setup.skill}
                starLabel="skill hobby"
                selected={timing === c}
                detail={hours > HOUR_PER_TICK ? formatHours(hours) : undefined}
                onToggle={() => {
                  learn();
                  updateDay(date, (d) => {
                    d.hobbies[c] = !d.hobbies[c];
                    delete d.hobbyHours[c];
                  });
                }}
                onTap={() => {
                  haptic.select();
                  setInfo(null);
                  setTiming((t) => (t === c ? null : c));
                }}
              />
            );
          })}
        </WaveGroup>
      </View>

      {/* A tapped goal's name, beside its circle. */}
      {info ? (
        <View style={[styles.bubble, styles.fromLeft, { top: rowTop(goals.indexOf(info)) }]} pointerEvents="none">
          <GoalInfo date={date} category={info} name={setup.goals[info].text} done={day.goals[info]} />
        </View>
      ) : null}
      {/* A tapped hobby's time, beside its circle. */}
      {timing ? (
        <View style={[styles.panel, { top: rowTop(hobbies.indexOf(timing)) - space.xs }]}>
          <HoursRow date={date} category={timing} name={setup.hobbies[timing].text} onClose={() => setTiming(null)} />
        </View>
      ) : null}
      {/* Until the first hold: how to tick, and which side is which. */}
      {!learned && !info && !timing ? (
        <Animated.View
          entering={enterSoft}
          exiting={exitSoft}
          pointerEvents="none"
          style={[styles.bubble, styles.fromLeft, styles.tip, { top: top - 58 }]}
        >
          <T variant="footnote" tone="ink2">
            Touch and hold a circle to tick it off. Goals on the left, hobbies on the right.
          </T>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { position: 'absolute' },
  // A small card beside a strip, on the page.
  bubble: {
    position: 'absolute',
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    borderRadius: radius.control,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  fromLeft: { left: STRIP_LANE, maxWidth: 280 },
  tip: { right: STRIP_LANE },
  panel: {
    position: 'absolute',
    left: STRIP_LANE,
    right: STRIP_LANE,
    shadowColor: '#000000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
});
