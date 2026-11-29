import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ISODate } from '@/domain/types';
import { useDay } from '@/features/hooks';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, radius, space } from '@/ui/theme';

import { Ember } from './day-layout';
import type { ActiveChallenge } from './today-board';

/**
 * Journal and Challenges on Today: two tiles side by side, each a symbol, a name and one line of
 * what is there. The tile is the button, so there is no chevron. Today's unwritten journal keeps
 * its breathing ember.
 */
export function TodayTiles({ date, active }: { date: ISODate; active: ActiveChallenge[] }) {
  const day = useDay(date);
  const written = !!(day.title || day.writing || day.media.length);
  const n = active.length;
  return (
    <View style={styles.row}>
      <Tile
        title="Journal"
        line={written ? day.title || 'Written today' : 'Not written yet'}
        onPress={() => router.push(`/close-day/${date}`)}
        hint="Opens today's journal"
        icon={
          <View style={[styles.icon, styles.journalIcon]}>
            {written ? null : <Ember />}
            <Icon name="square.and.pencil" size={16} color={colors.onAccent} weight="semibold" />
          </View>
        }
      />
      <Tile
        title="Challenges"
        line={n ? `${n} under way` : 'None under way'}
        onPress={() => router.push('/challenges')}
        hint="Opens your challenges"
        icon={
          <View style={[styles.icon, styles.challengeIcon]}>
            <Icon name="flag.fill" size={15} color={colors.accent} />
          </View>
        }
      />
    </View>
  );
}

function Tile({
  title,
  line,
  icon,
  onPress,
  hint,
}: {
  title: string;
  line: string;
  icon: ReactNode;
  onPress: () => void;
  hint: string;
}) {
  return (
    <Press
      feedback="highlight"
      onPress={onPress}
      accessibilityLabel={`${title}, ${line}`}
      accessibilityHint={hint}
      containerStyle={styles.flex}
      style={styles.tile}
    >
      {icon}
      <View style={styles.words}>
        <T variant="headline" numberOfLines={1}>
          {title}
        </T>
        <T variant="footnote" tone="ink2" numberOfLines={1}>
          {line}
        </T>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: space.m },
  tile: {
    gap: space.l,
    padding: space.l,
    minHeight: 120,
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderRadius: radius.section,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    borderCurve: 'continuous',
  },
  words: { gap: 2 },
  icon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  journalIcon: { backgroundColor: colors.accent },
  challengeIcon: { backgroundColor: colors.accentSoft },
});
