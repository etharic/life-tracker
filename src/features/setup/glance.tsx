import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { monthName } from '@/domain/dates';
import { NAMES } from '@/domain/names';
import { CATEGORY_LABEL, type Category, type MonthId, type MonthSetup } from '@/domain/types';
import { orderedGoals, orderedHobbies } from '@/features/hooks';
import { CATEGORY_ICON } from '@/features/day/today-board';
import { Icon } from '@/ui/icon';
import { enterSoft } from '@/ui/motion';
import { T } from '@/ui/text';
import { colors, space } from '@/ui/theme';

/** The new month on one calm page: its four goals, its four hobbies and Kevin's Rule. */
export function Glance({ month, setup }: { month: MonthId; setup: MonthSetup }) {
  return (
    <Animated.View entering={enterSoft} style={styles.wrap}>
      <T variant="pageTitle" accessibilityRole="header">
        {monthName(month)}
      </T>
      <View style={styles.list}>
        {orderedGoals(setup).map((c) => (
          <Line key={c} category={c} text={setup.goals[c].text} star={c === setup.priority} goal />
        ))}
      </View>
      <View style={styles.list}>
        {orderedHobbies(setup).map((c) => (
          <Line key={c} category={c} text={setup.hobbies[c].text} star={c === setup.skill} />
        ))}
      </View>
      {setup.extremeThing ? (
        <View style={styles.rule}>
          <T variant="footnote" tone="ink2">
            {NAMES.kevin}
          </T>
          <T variant="journalTitle">{setup.extremeThing}</T>
        </View>
      ) : null}
    </Animated.View>
  );
}

function Line({ category, text, star, goal }: { category: Category; text: string; star: boolean; goal?: boolean }) {
  const tint = goal ? colors.accent : colors.hobby;
  return (
    <View
      style={styles.line}
      accessible
      accessibilityLabel={`${CATEGORY_LABEL[category]}: ${text}${star ? (goal ? ', priority goal' : ', skill hobby') : ''}`}
    >
      <View style={[styles.face, { backgroundColor: goal ? colors.accentSoft : colors.hobbySoft }]}>
        <Icon name={CATEGORY_ICON[category]} size={15} color={tint} weight="medium" />
      </View>
      <T variant="body" weight={star ? '600' : '400'} style={styles.flex}>
        {text}
      </T>
      {star ? <Icon name="star.fill" size={13} color={tint} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xxl, paddingTop: space.xxl },
  list: { gap: space.m },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  face: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  rule: { gap: space.xs },
});
