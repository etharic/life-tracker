import { router, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { promptHome, type Prompt } from '@/domain/prompts';
import { useJournal } from '@/state/journal';
import { haptic } from '@/ui/haptics';
import { exitSoft, layoutMove } from '@/ui/motion';
import { Icon } from '@/ui/icon';
import { Press } from '@/ui/press';
import { T } from '@/ui/text';
import { colors, radius, space, TARGET } from '@/ui/theme';

export function promptHref(p: Prompt): Href {
  switch (p.kind) {
    case 'week-close':
      return `/week-close/${p.ref}`;
    case 'week-start':
      return `/week-start/${p.ref}`;
    case 'setup':
      return `/setup/${p.ref}`;
    case 'month-close':
      return `/month-close/${p.ref}`;
    case 'year-close':
      return `/year-review/${p.ref}`;
    case 'backup':
      return p.ref === 'copy' ? '/drive' : p.ref === 'photos' ? '/photos' : '/backup';
  }
}

function SmallButton({ title, onPress, filled }: { title: string; onPress: () => void; filled?: boolean }) {
  return (
    <Press
      onPress={onPress}
      accessibilityLabel={title}
      style={[styles.small, filled ? styles.smallFilled : styles.smallPlain]}
    >
      <T variant="subhead" weight="600" chrome style={{ color: filled ? colors.onAccent : colors.ink2 }}>
        {title}
      </T>
    </Press>
  );
}

/** Clears a reminder from Today, as a notification is cleared: it then waits in Plan while still useful. */
function clear(prompts: Prompt[]) {
  const { skipPrompt } = useJournal.getState();
  for (const p of prompts) skipPrompt(promptHome(p.kind, p.ref), p.id, '');
  haptic.commit();
}

function ClearButton({ prompt }: { prompt: Prompt }) {
  return (
    <Press
      onPress={() => clear([prompt])}
      hitSlop={10}
      accessibilityLabel={`Clear ${prompt.title.toLowerCase()}`}
      accessibilityHint="It waits in Plan, under Cleared from Today"
      style={styles.clear}
    >
      <Icon name="xmark" size={11} color={colors.ink2} weight="bold" />
    </Press>
  );
}

function PromptLine({ prompt, single }: { prompt: Prompt; single: boolean }) {
  return (
    <View style={[styles.line, !single && styles.lineRow]}>
      <View style={[styles.lineHead, !single && styles.flex]}>
        <View style={styles.flex}>
          <T variant="headline">{prompt.title}</T>
          <T variant="footnote" tone="ink2">
            {prompt.detail}
          </T>
        </View>
        {single ? <ClearButton prompt={prompt} /> : null}
      </View>
      <View style={styles.actions}>
        <SmallButton title={single ? 'Open' : 'Do'} filled onPress={() => router.push(promptHref(prompt))} />
        {!single ? <ClearButton prompt={prompt} /> : null}
      </View>
    </View>
  );
}

/**
 * The one card at the top of Today. Never a pop-up, never red. Several pending prompts are
 * listed oldest first. Each clears like a notification (its ×, or Clear all); a cleared one
 * waits in Plan, under Cleared from Today, while it is still worth doing.
 */
export function PromptCard({ prompts: all }: { prompts: Prompt[] }) {
  // Upkeep (the backup) is not a ritual of the day: it waits in one quiet row at the end of Today.
  const prompts = all.filter((p) => p.kind !== 'backup');
  if (!prompts.length) return null;
  const single = prompts.length === 1;
  // A cleared prompt fades out and the card settles around what is left.
  return (
    <Animated.View style={styles.card} accessibilityRole="summary" exiting={exitSoft} layout={layoutMove}>
      {!single ? (
        <View style={styles.head}>
          <T variant="subhead" weight="600" style={[styles.noticeText, styles.flex]}>
            {`${prompts.length} things to close`}
          </T>
          <Press onPress={() => clear(prompts)} hitSlop={8} accessibilityLabel="Clear all">
            <T variant="subhead" weight="600" chrome tone="ink2">
              Clear all
            </T>
          </Press>
        </View>
      ) : null}
      {single ? (
        <PromptLine prompt={prompts[0]} single />
      ) : (
        <View style={styles.list}>
          {prompts.map((p) => (
            <Animated.View key={p.id} style={styles.item} exiting={exitSoft} layout={layoutMove}>
              <PromptLine prompt={p} single={false} />
            </Animated.View>
          ))}
        </View>
      )}
    </Animated.View>
  );
}

/**
 * Upkeep at the foot of Today, one row (as iOS Settings suggests things): what is due and why, the
 * whole row opens it. It never leads the day.
 */
export function UpkeepRow({ prompts }: { prompts: Prompt[] }) {
  const p = prompts.find((x) => x.kind === 'backup');
  if (!p) return null;
  return (
    <Animated.View exiting={exitSoft} layout={layoutMove}>
      <Press
        feedback="highlight"
        onPress={() => router.push(promptHref(p))}
        accessibilityLabel={`${p.title}. ${p.detail}`}
        accessibilityHint="Opens Export and backup"
        style={styles.upkeep}
      >
        <View style={styles.upkeepIcon}>
          <Icon name="externaldrive" size={16} color={colors.accent} weight="semibold" />
        </View>
        <View style={styles.flex}>
          <T variant="subhead" weight="600">
            {p.title}
          </T>
          <T variant="footnote" tone="ink2" numberOfLines={2}>
            {p.detail}
          </T>
        </View>
        <Icon name="chevron.right" size={13} color={colors.ink3} weight="semibold" />
      </Press>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  upkeep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    padding: space.m,
    borderRadius: radius.section,
    borderCurve: 'continuous',
    backgroundColor: colors.noticeSoft,
  },
  upkeepIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1, gap: 2 },
  noticeText: { color: colors.notice },
  // What is due: a clay box, the one kind of box the app keeps, so the eye goes to it.
  card: {
    backgroundColor: colors.noticeSoft,
    borderRadius: radius.section,
    borderCurve: 'continuous',
    padding: space.l,
    gap: space.m,
  },
  list: { gap: space.s },
  item: { backgroundColor: colors.surface, borderRadius: radius.control, padding: space.m + 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  line: { gap: space.m },
  lineRow: { flexDirection: 'row', alignItems: 'center' },
  lineHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.s, justifyContent: 'flex-end' },
  // The ×: small and quiet, as on a notification.
  clear: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  small: {
    minHeight: 36,
    minWidth: TARGET + 8,
    paddingHorizontal: space.l,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallFilled: { backgroundColor: colors.accentStrong },
  smallPlain: { backgroundColor: colors.scrim },
});
