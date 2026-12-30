import { useEffect, useState } from 'react';
import { Settings, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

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
import { Grown } from '@/ui/grown';
import { colors, radius, space, usePalette } from '@/ui/theme';

import { GoalInfo, HabitDot, HoursRow } from './day-layout';
import { STRIP_DOT, STRIP_GAP, takeIntro, WaveGroup } from './today-board';

/** From the screen's edge to a strip's circles, and the capsule's padding round them. */
const EDGE = 6;
/** The capsule's body: the column of four circles with EDGE all round it. */
const WING_W = EDGE + STRIP_DOT + EDGE;
const WING_H = EDGE + 4 * STRIP_DOT + 3 * STRIP_GAP + EDGE;
/** The middle of a circle, from its edge of the screen. */
const DOT_X = EDGE + STRIP_DOT / 2;
/** The small inward curves where a capsule meets the screen's edge, so it grows out of it. */
const FILLET = 12;

/**
 * The outline of a capsule folding out from the left edge (x = 0): flat on the edge, round on its
 * inner side, flaring into the edge at its top and bottom. The right one is its mirror.
 */
function wingPath(): string {
  const w = WING_W;
  const r = w / 2;
  const f = FILLET;
  const h = WING_H;
  return [
    `M0 0`,
    `A${f} ${f} 0 0 0 ${f} ${f}`,
    `L${w - r} ${f}`,
    `A${r} ${r} 0 0 1 ${w} ${f + r}`,
    `L${w} ${f + h - r}`,
    `A${r} ${r} 0 0 1 ${w - r} ${f + h}`,
    `L${f} ${f + h}`,
    `A${f} ${f} 0 0 0 0 ${h + 2 * f}`,
    `Z`,
  ].join(' ');
}
const WING = wingPath();

/** The capsule behind one strip, drawn from the screen's edge. */
function Wing({ side }: { side: 'left' | 'right' }) {
  const p = usePalette();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wingShadow]}>
      <Svg width={WING_W} height={WING_H + 2 * FILLET} style={side === 'right' ? styles.mirror : undefined}>
        <Path d={WING} fill={p.fill} />
      </Svg>
    </View>
  );
}
/**
 * The lane a strip keeps for itself on each side of Today: its capsule and a small breath after
 * it. The page's content starts after it, so nothing ever sits under or against a capsule.
 */
export const STRIP_LANE = WING_W + 8;

/**
 * Today's goals and hobbies, where a thumb reaches them (after the one-handed reach zones of
 * iOS): two strips down the screen's edges, starting at its middle, goals on the left and hobbies
 * on the right, four circles each. They stay put while the page scrolls. Hold a circle to tick
 * it; a tap on a goal names it beside its circle, a tap on a hobby opens its time beside it.
 */
export function HabitStrips({
  date,
  learned,
  onLearn,
}: {
  date: ISODate;
  /** The first circle has been held (the page then drops its how-to line). */
  learned: boolean;
  onLearn: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const setup = useMonth(monthOf(date)).setup;
  const day = useDay(date);
  const [timing, setTiming] = useState<HobbyCategory | null>(null);
  const [info, setInfo] = useState<GoalCategory | null>(null);
  const [intro] = useState(takeIntro);
  const learn = () => {
    if (!learned) onLearn();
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
      <View style={[styles.strip, { top: top - EDGE - FILLET, left: 0 }]}>
        <Wing side="left" />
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
      <View style={[styles.strip, { top: top - EDGE - FILLET, right: 0 }]}>
        <Wing side="right" />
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
      {goals.map((c, i) => (
        <Grown
          key={c}
          open={info === c}
          x={DOT_X - STRIP_LANE}
          y={STRIP_DOT / 2}
          touch={false}
          style={[styles.bubble, styles.fromLeft, { top: rowTop(i) }]}
        >
          <GoalInfo date={date} category={c} name={setup.goals[c].text} done={day.goals[c]} />
        </Grown>
      ))}
      {/* A tapped hobby's time, beside its circle. */}
      {hobbies.map((c, i) => (
        <Grown
          key={c}
          open={timing === c}
          x={width - STRIP_LANE - DOT_X}
          y={STRIP_DOT / 2 + space.xs}
          style={[styles.panel, { top: rowTop(i) - space.xs }]}
        >
          <HoursRow date={date} category={c} name={setup.hobbies[c].text} />
        </Grown>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { position: 'absolute', width: WING_W, paddingHorizontal: EDGE, paddingVertical: EDGE + FILLET },
  // A soft shade on the page side, as if the capsule were folded round from the back.
  wingShadow: {
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
  },
  mirror: { transform: [{ scaleX: -1 }] },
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
  panel: {
    position: 'absolute',
    left: STRIP_LANE,
    right: STRIP_LANE,
    shadowColor: '#000000',
    // Bigger than a goal's card, so it floats a little higher.
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 7 },
  },
});
