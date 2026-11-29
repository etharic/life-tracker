import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import type { ISODate, MediaRef } from '@/domain/types';
import { useDay } from '@/features/hooks';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, radius, space, TARGET } from '@/ui/theme';

import { Ember } from './day-layout';
import type { ActiveChallenge } from './today-board';

/** "2 photos · 1 voice note": what a day's entry carries besides its words. */
function mediaLine(media: MediaRef[]): string {
  const count = (k: MediaRef['kind']) => media.filter((m) => m.kind === k).length;
  const part = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : null);
  return [
    part(count('photo'), 'photo', 'photos'),
    part(count('video'), 'video', 'videos'),
    part(count('audio'), 'voice note', 'voice notes'),
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Today's journal, as one card (after Apple Journal and Day One): the breathing ember and the
 * name, then either the day's own words (its line in the serif face, a glimpse of the writing)
 * or an invitation to write its one line. The whole card opens the entry.
 */
export function JournalCard({ date }: { date: ISODate }) {
  const day = useDay(date);
  const written = !!(day.title || day.writing || day.media.length);
  const extras = mediaLine(day.media);
  return (
    <Press
      feedback="highlight"
      onPress={() => router.push(`/close-day/${date}`)}
      accessibilityLabel={written ? `Journal, ${day.title || 'written today'}` : 'Journal, not written yet'}
      accessibilityHint="Opens today's journal"
      style={styles.card}
    >
      <View style={styles.head}>
        <View style={styles.icon}>
          {written ? null : <Ember />}
          <Icon name="square.and.pencil" size={16} color={colors.onAccent} weight="semibold" />
        </View>
        <View style={styles.flex}>
          <T variant="headline">Journal</T>
          {written && extras ? (
            <T variant="footnote" tone="ink2" numberOfLines={1}>
              {extras}
            </T>
          ) : null}
        </View>
      </View>
      {written ? (
        <View style={styles.words}>
          {day.title ? (
            <T variant="journalTitle" numberOfLines={2}>
              {day.title}
            </T>
          ) : null}
          {day.writing ? (
            <T variant="journalBody" tone="ink2" numberOfLines={3}>
              {day.writing}
            </T>
          ) : null}
        </View>
      ) : (
        <T variant="journalTitle" tone="ink3">
          One line for the day…
        </T>
      )}
    </Press>
  );
}

/**
 * Challenges, inside the journal: one row (a round symbol, the name, a line of what is there, a
 * chevron). A tap opens the challenges screen, where they are logged.
 */
export function ChallengesRow({ active }: { active: ActiveChallenge[] }) {
  const n = active.length;
  return (
    <View style={styles.bare}>
      <Press
        feedback="highlight"
        onPress={() => router.push('/challenges')}
        accessibilityLabel={`Challenges, ${n ? `${n} under way` : 'none under way'}`}
        accessibilityHint="Opens your challenges"
      >
        <View style={styles.row}>
          <View style={[styles.icon, styles.challengeIcon]}>
            <Icon name="flag.fill" size={15} color={colors.accent} />
          </View>
          <View style={styles.flex}>
            <T variant="headline">Challenges</T>
            <T variant="footnote" tone="ink2">
              {n ? `${n} under way` : 'Nothing under way'}
            </T>
          </View>
          <Icon name="chevron.right" size={13} color={colors.ink3} weight="semibold" />
        </View>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 1 },
  card: {
    gap: space.m,
    padding: space.l,
    backgroundColor: colors.surface,
    borderRadius: radius.section,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    borderCurve: 'continuous',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  words: { gap: space.xs },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
  },
  challengeIcon: { backgroundColor: colors.accentSoft },
  // On the paper, as the fields around it are: the row reaches the screen gutter.
  bare: { marginHorizontal: -space.l },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.l, minHeight: TARGET + 16 },
});
